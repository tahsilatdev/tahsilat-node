import * as http from 'http';
import { Socket } from 'net';

export function evictIdleSockets(agent: http.Agent, idleMilliseconds: number): void {
  const idleSockets = new WeakSet<Socket>();
  const watchedSockets = new WeakSet<Socket>();

  agent.on('free', (socket: Socket) => {
    idleSockets.add(socket);
    socket.setTimeout(idleMilliseconds);

    if (watchedSockets.has(socket)) {
      return;
    }

    watchedSockets.add(socket);
    socket.on('timeout', () => {
      if (idleSockets.has(socket)) {
        socket.destroy();
      }
    });
    socket.on('tahsilatReuse', () => {
      idleSockets.delete(socket);
      socket.setTimeout(0);
    });
  });
}

export function markSocketInUse(socket: Socket): void {
  socket.emit('tahsilatReuse');
}
