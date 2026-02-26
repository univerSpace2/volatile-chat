import { useMemo } from "react";
import { ChatView } from "./components/ChatView";
import { JoinView } from "./components/JoinView";
import { useChatClient } from "./hooks/useChatClient";

function findLatestJoinError(
  errors: ReturnType<typeof useChatClient>["store"]["errors"]
) {
  for (let i = errors.length - 1; i >= 0; i -= 1) {
    if (errors[i].event === "join") {
      return errors[i];
    }
  }
  return null;
}

export default function App() {
  const { store, join, sendMessage, pruneExpired, reconnect, clearErrors, socketEndpoint } = useChatClient();
  const latestJoinError = useMemo(() => findLatestJoinError(store.errors), [store.errors]);
  const hasJoined = Boolean(store.client);

  return (
    <div className="app-shell">
      <div className="orb orb-left" />
      <div className="orb orb-right" />
      <div className="mesh" />

      {!hasJoined ? (
        <JoinView
          connection={store.connection}
          latestError={latestJoinError}
          socketEndpoint={socketEndpoint}
          onJoin={join}
        />
      ) : (
        <ChatView
          store={store}
          onSend={sendMessage}
          onPruneExpired={pruneExpired}
          onReconnect={reconnect}
          onClearErrors={clearErrors}
        />
      )}
    </div>
  );
}
