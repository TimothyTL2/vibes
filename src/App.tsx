import { useEffect, useRef, useState } from 'react';
import { useVibesSocket } from './useSocket';

function getOrCreateVisitorId(): string {
  const key = 'vibes_visitor_id';
  const existing = window.localStorage.getItem(key);
  if (existing) return existing;
  const id = Math.random().toString(36).substring(2) + Date.now().toString(36);
  window.localStorage.setItem(key, id);
  return id;
}

type AppProps = {
  roomId: string;
};

export function App({ roomId }: AppProps) {
  const [visitorId] = useState(getOrCreateVisitorId);
  const { myPosition, setMyPosition, otherPositions } = useVibesSocket(roomId, visitorId);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);

  useEffect(() => {
    const handlePointerUp = () => {
      isDraggingRef.current = false;
    };
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const updateFromPointer = (clientY: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const relative = (rect.bottom - clientY) / rect.height; // bottom = 0, top = 1
    const clamped = Math.max(0, Math.min(1, relative));
    setMyPosition(clamped * 100);
  };

  const handleTrackPointerDown: React.PointerEventHandler<HTMLDivElement> = (e) => {
    e.preventDefault();
    isDraggingRef.current = true;
    updateFromPointer(e.clientY);
  };

  const handleTrackPointerMove: React.PointerEventHandler<HTMLDivElement> = (e) => {
    if (!isDraggingRef.current) return;
    e.preventDefault();
    updateFromPointer(e.clientY);
  };

  return (
    <main className="vibes-app">
      <div className="vibes-center">
        <div
          className="slider-track"
          ref={trackRef}
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
        >
          {otherPositions.map((pos, index) => (
            <div
              key={index}
              className="slider-thumb shadow"
              style={{ bottom: `${pos}%` }}
            />
          ))}
          <div
            className="slider-thumb mine"
            style={{ bottom: `${myPosition}%` }}
          />
        </div>
      </div>
    </main>
  );
}
