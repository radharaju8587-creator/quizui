Run the simple Socket.IO server for local testing:

1. Install server dependencies:

```bash
npm install express socket.io
```

2. Start the server:

```bash
node server.cjs
```

The client expects the Socket.IO server at `http://localhost:3000`. Adjust `src/socket.js` if your server runs on another host/port.
