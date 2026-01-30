import { io } from 'socket.io-client';

// Adjust the server URL/port as needed when you run the server
const socket = io('http://localhost:3000');

export default socket;
