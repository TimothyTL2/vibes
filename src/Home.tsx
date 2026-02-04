function generateId(): string {
  return Math.random().toString(36).substring(2, 10);
}

export function Home() {
  const handleCreateSession = () => {
    const roomId = generateId();
    const url = `/room/${roomId}`;
    window.history.pushState({}, '', url);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  return (
    <div className="home">
      <div className="home-content">
        <button onClick={handleCreateSession} className="create-button">
          Create Room
        </button>
      </div>
    </div>
  );
}
