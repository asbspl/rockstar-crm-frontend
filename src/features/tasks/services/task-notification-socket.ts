import { io, type Socket } from "socket.io-client";
import { storageService } from "../../../services/storage.service";
import { env } from "../../../config/env";

const ACCESS_TOKEN_KEY = "rockstar_access_token";

let notificationSocket: Socket | null = null;

function getApiOrigin(): string {
    return new URL(
        env.apiBaseUrl || window.location.origin,
        window.location.origin
    ).origin;
}

export function getTaskNotificationSocket(): Socket {
    if (!notificationSocket) {
        notificationSocket = io(getApiOrigin(), {
            autoConnect: false,
            withCredentials: true,
            transports: ["websocket", "polling"],
            auth: (callback) => {
                const token = storageService.get(ACCESS_TOKEN_KEY);
                callback({ token: token || "" });
            },
            reconnection: true,
            reconnectionAttempts: Infinity,
            reconnectionDelay: 1000,
            reconnectionDelayMax: 5000,
            timeout: 20000,
        });
    }

    return notificationSocket;
}

export function connectTaskNotificationSocket(): Socket {
    const socket = getTaskNotificationSocket();

    if (!socket.connected) {
        socket.connect();
    }

    return socket;
}

export function disconnectTaskNotificationSocket(): void {
    if (notificationSocket) {
        notificationSocket.removeAllListeners();
        notificationSocket.disconnect();
        notificationSocket = null;
    }
}