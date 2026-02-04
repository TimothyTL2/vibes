import { useState, useEffect, useRef, useCallback } from 'react';

type SendMessage = {
  type: string;
  [key: string]: unknown;
};

// Hook for Vibes slider: manages WebSocket connection and slider positions
export function useVibesSocket(roomId: string, visitorId: string) {
  const [isConnected, setIsConnected] = useState(false);
  const [myPosition, setMyPositionState] = useState<number>(50);
  const [allPositions, setAllPositions] = useState<number[]>([]);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/room/${roomId}`);
    socketRef.current = ws;

    ws.onopen = () => {
      console.log('Connected to room:', roomId);
      setIsConnected(true);
      ws.send(JSON.stringify({ type: 'join', visitorId }));
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'positions' && Array.isArray(data.positions)) {
          setAllPositions(data.positions as number[]);
        }
      } catch (err) {
        console.error('Error parsing message:', err);
      }
    };

    ws.onclose = () => {
      console.log('Disconnected from room:', roomId);
      setIsConnected(false);
    };

    ws.onerror = (err) => {
      console.error('WebSocket error:', err);
    };

    return () => {
      ws.close();
    };
  }, [roomId, visitorId]);

  const send = useCallback((msg: SendMessage) => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify(msg));
    }
  }, []);

  const setMyPosition = useCallback(
    (position: number) => {
      const clamped = Math.max(0, Math.min(100, position));
      setMyPositionState(clamped);
      send({ type: 'update_position', position: clamped });
    },
    [send],
  );

  // Derive other positions by removing the entry closest to myPosition
  const otherPositions = allPositions.length
    ? (() => {
        const idx = allPositions.reduce((bestIdx, value, i) => {
          const bestVal = allPositions[bestIdx];
          return Math.abs(value - myPosition) < Math.abs(bestVal - myPosition) ? i : bestIdx;
        }, 0);
        return allPositions.filter((_, i) => i !== idx);
      })()
    : [];

  return { isConnected, myPosition, setMyPosition, otherPositions };
}
