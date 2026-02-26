import { FormEvent, useMemo, useState } from "react";
import type { ConnectionState } from "../chatTypes";
import type { ErrorEvent } from "../lib/protocol";

interface JoinViewProps {
  connection: ConnectionState;
  latestError: ErrorEvent | null;
  socketEndpoint: string;
  onJoin: (nickname: string) => void;
}

export function JoinView({ connection, latestError, socketEndpoint, onJoin }: JoinViewProps) {
  const [nickname, setNickname] = useState("");

  const buttonLabel = useMemo(() => {
    if (connection === "connecting" || connection === "reconnecting") {
      return "연결 중...";
    }
    return "채팅 입장";
  }, [connection]);

  const isBusy = connection === "connecting" || connection === "reconnecting";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onJoin(nickname);
  }

  return (
    <section className="panel join-panel">
      <p className="eyebrow">VOLATILE CHAT</p>
      <h1 className="panel-title">휘발성 채팅을 즐겨보세요</h1>
      <p className="panel-description">
        이름만 입력하고 바로 참여하세요.
        <br />
        메시지는 1분동안 점점 사라집니다
      </p>

      <form className="join-form" onSubmit={handleSubmit}>
        <label htmlFor="nickname" className="label">
          닉네임
        </label>
        <input
          id="nickname"
          type="text"
          autoComplete="off"
          value={nickname}
          maxLength={20}
          placeholder="예: 우주를줄까나"
          onChange={(event) => setNickname(event.target.value)}
        />
        <button type="submit" disabled={isBusy}>
          {buttonLabel}
        </button>
      </form>

      <div className="endpoint-note">
        <span>Made by</span>
        <code>UniverSpace</code>
      </div>

      {latestError ? (
        <p className="inline-error" role="alert">
          {latestError.message}
        </p>
      ) : null}
    </section>
  );
}

