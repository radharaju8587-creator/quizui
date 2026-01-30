const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

io.on('connection', (socket) => {
  console.log('client connected', socket.id);

  socket.on('join', (room) => {
    console.log(`socket ${socket.id} joining room ${room}`);
    socket.join(room);
  });

  socket.on('postQuestion', (payload) => {
    const { competitionId, question } = payload;
    if (!competitionId) return;
    console.log(`Posting question to room ${competitionId}`);
    io.to(competitionId).emit('newQuestion', { question });
  });

  socket.on('submitAnswer', (data) => {
    // Placeholder: handle submitted answers from participants
    console.log('Answer submitted', data);
  });

  socket.on('disconnect', () => {
    console.log('client disconnected', socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Socket.IO server running on port ${PORT}`);
});
