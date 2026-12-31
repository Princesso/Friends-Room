'use strict';

const { test, before, after, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { EventEmitter, once } = require('node:events');
const { io: connectClient } = require('socket.io-client');
const { createServer } = require('../server/server');

let instance;
let url;
let clients;

before(() => {
  mock.method(console, 'log', () => {});
});

after(() => {
  mock.restoreAll();
});

beforeEach(async () => {
  instance = createServer();
  clients = [];
  instance.server.listen(0, '127.0.0.1');
  await once(instance.server, 'listening');
  url = `http://127.0.0.1:${instance.server.address().port}`;
});

afterEach(async () => {
  for (const client of clients) {
    client.disconnect();
  }
  await new Promise((resolve) => instance.io.close(resolve));
});

async function get(target) {
  const response = await fetch(target);
  const body = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    text: async () => body
  };
}

async function client(transport = 'websocket') {
  const socket = connectClient(url, {
    transports: [transport],
    reconnection: false,
    forceNew: true,
    timeout: 3000
  });
  clients.push(socket);
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return socket;
}

function nextMessage(socket) {
  return once(socket, 'newMessage', { signal: AbortSignal.timeout(3000) })
    .then(([message]) => message);
}

test('serves the home page and browser assets', async () => {
  const home = await get(url + '/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /<title>Friends room<\/title>/);

  for (const asset of ['/js/index.js', '/socket.io/socket.io.js']) {
    const response = await get(url + asset);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /javascript/);
  }
});

test('does not serve files outside the public directory', async () => {
  for (const asset of ['/package.json', '/server/server.js', '/missing']) {
    const response = await get(url + asset);
    assert.equal(response.status, 404);
  }
});

for (const transport of ['polling', 'websocket']) {
  test(`broadcasts messages to all connected clients over ${transport}`, async () => {
    const sender = await client(transport);
    const receiver = await client(transport);
    const messages = Promise.all([nextMessage(sender), nextMessage(receiver)]);
    const start = Date.now();

    sender.emit('createMessage', { from: 'Alice', text: 'Hello', createdAt: 0, extra: 'ignored' });

    for (const message of await messages) {
      assert.deepEqual(Object.keys(message).sort(), ['createdAt', 'from', 'text']);
      assert.equal(message.from, 'Alice');
      assert.equal(message.text, 'Hello');
      assert.ok(message.createdAt >= start && message.createdAt <= Date.now());
    }
  });
}

test('ignores malformed messages and keeps serving', async () => {
  const socket = await client();
  const received = [];
  socket.on('newMessage', (message) => received.push(message));
  const marker = nextMessage(socket);

  socket.emit('createMessage');
  for (const invalid of [null, 'text', 42, [], {}, { from: 'Alice' }, { text: 'Hello' }, { from: {}, text: 'Hello' }, { from: 'Alice', text: [] }]) {
    socket.emit('createMessage', invalid);
  }
  socket.emit('createMessage', { from: 'Bob', text: 'Still here' });

  assert.equal((await marker).text, 'Still here');
  assert.equal(received.length, 1);
  assert.equal((await get(url + '/')).status, 200);
});

test('removes disconnected clients', async () => {
  const socket = await client();
  const serverSocket = instance.io.sockets.sockets.get(socket.id);
  const disconnected = once(serverSocket, 'disconnect');
  socket.disconnect();
  await disconnected;
  assert.equal(instance.io.sockets.sockets.size, 0);
});

test('browser client sends a message on connection and logs events', () => {
  const socket = new EventEmitter();
  const sent = [];
  const logs = [];
  socket.emit = (event, data) => {
    sent.push({ event, data });
    return true;
  };
  const source = fs.readFileSync(path.join(__dirname, '../public/js/index.js'), 'utf8');
  vm.runInNewContext(source, {
    io: () => socket,
    console: { log: (...args) => logs.push(args) },
    Date
  });

  EventEmitter.prototype.emit.call(socket, 'connect');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].event, 'createMessage');
  assert.equal(typeof sent[0].data.from, 'string');
  assert.equal(typeof sent[0].data.text, 'string');

  const message = { from: 'Alice', text: 'Hello' };
  EventEmitter.prototype.emit.call(socket, 'newMessage', message);
  assert.deepEqual(logs.at(-1), ['newMessage', message]);

  EventEmitter.prototype.emit.call(socket, 'disconnect');
  assert.deepEqual(logs.at(-1), ['Disconnected from server']);
});

test('standalone server honours the PORT environment variable', async () => {
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));

  const child = spawn(process.execPath, [path.join(__dirname, '../server/server.js')], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const exited = once(child, 'exit');
  try {
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error('Server startup timed out: ' + output)), 5000);
      child.stdout.on('data', (chunk) => {
        output += chunk;
        if (output.includes(`app listening at ${port}`)) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.stderr.on('data', (chunk) => { output += chunk; });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Server exited with code ${code}: ${output}`));
      });
    });
    const response = await get(`http://127.0.0.1:${port}/`);
    assert.equal(response.status, 200);
  } finally {
    child.kill();
    await exited;
  }
});
