const connectedUsers = new Map();

export const setupSocketServer = (io) => {
  io.on("connection", (socket) => {
    socket.on("register_user", ({ userId }) => {
      if (!userId) {
        return;
      }
      connectedUsers.set(userId, socket.id);
    });

    socket.on("call_user", ({ toUserId, fromUser, meeting }) => {
      const receiverSocketId = connectedUsers.get(toUserId);
      if (!receiverSocketId) {
        socket.emit("user_unavailable", { toUserId });
        return;
      }

      io.to(receiverSocketId).emit("incoming_call", {
        fromUser,
        meeting,
      });
    });

    socket.on("call_accepted", ({ toUserId, byUserId, meeting }) => {
      const callerSocketId = connectedUsers.get(toUserId);
      if (!callerSocketId) {
        return;
      }

      io.to(callerSocketId).emit("call_accepted", {
        byUserId,
        meeting,
      });
    });

    socket.on("call_rejected", ({ toUserId, byUserId }) => {
      const callerSocketId = connectedUsers.get(toUserId);
      if (!callerSocketId) {
        return;
      }

      io.to(callerSocketId).emit("call_rejected", { byUserId });
    });

    socket.on("disconnect", () => {
      for (const [userId, socketId] of connectedUsers.entries()) {
        if (socketId === socket.id) {
          connectedUsers.delete(userId);
          break;
        }
      }
    });
  });
};
