'use strict';

const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

function createServer() {
  const publicPath = path.join(__dirname, '../public');
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server);

  io.on('connection', (socket) => {
    console.log('new Client connected');

    socket.on('createMessage', (message) => {
      if (
        !message ||
        typeof message !== 'object' ||
        Array.isArray(message) ||
        typeof message.from !== 'string' ||
        typeof message.text !== 'string'
      ) {
        return;
      }
      console.log('create message', message);
      io.emit('newMessage', {
        from: message.from,
        text: message.text,
        createdAt: new Date().getTime()
      });
    });

    socket.on('disconnect', () => {
      console.log('Disconnected from client');
    });
  });

  app.use(express.static(publicPath));

  return { app, server, io };
}

if (require.main === module) {
  const port = process.env.PORT || 8086;
  const { server } = createServer();
  server.listen(port, function () {
    console.log(`app listening at ${port}`);
  });
}

module.exports = { createServer };
