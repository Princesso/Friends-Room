# Friends Room

A small real-time messaging application built with Express and Socket.IO. When a browser connects, it sends a sample message to the server, which broadcasts it to every connected client. Messages are printed to the browser console.

## Requirements

- Node.js 22.18 or later in the 22.x series, or Node.js 24 or later
- npm

The repository includes a `.nvmrc` file. If you use nvm, run `nvm install && nvm use`.

## Setup

```bash
git clone https://github.com/Princesso/Friends-Room.git
cd Friends-Room
npm ci
npm start
```

Open [http://localhost:8086](http://localhost:8086) and open the browser's developer console to see the messages.

The server listens on port 8086 by default. Set the `PORT` environment variable to use another port:

```bash
PORT=3000 npm start
```

## Scripts

| Command | Description |
| --- | --- |
| `npm start` | Start the server |
| `npm run start:dev` | Start the server and restart it automatically when files change |
| `npm run lint` | Run ESLint |
| `npm test` | Run the tests with the built-in Node.js test runner |

## Socket events

- `createMessage`: Sent by a client with `from` and `text` string fields.
- `newMessage`: Broadcast by the server to all connected clients with `from`, `text` and a server-generated `createdAt` timestamp in milliseconds. Invalid messages are ignored.

## Project structure

- `server/server.js`: Express and Socket.IO server
- `public/index.html`: Page served to browsers
- `public/js/index.js`: Browser client
- `test/server.test.js`: Server and client tests
- `.github/workflows/ci.yml`: Linting and tests on Node.js 22 and 24

## Deployment

Install only the runtime dependencies with `npm ci --omit=dev`, then run `npm start`. The default branch is `develop`.

## License

ISC
