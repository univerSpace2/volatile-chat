import {
  FormEvent,
  KeyboardEvent,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import type { ChatStore, ConnectionState } from "../chatTypes";
import { getOpacity } from "../lib/opacity";
import { MESSAGE_TTL_MS, MAX_MESSAGE_LENGTH, type ChatMessage, type ErrorEvent } from "../lib/protocol";

interface ChatViewProps {
  store: ChatStore;
  onSend: (text: string) => void;
  onPruneExpired: (now?: number) => void;
  onReconnect: () => void;
  onClearErrors: () => void;
}

const connectionLabelMap: Record<ConnectionState, string> = {
  connected: "Connected",
  connecting: "Connecting",
  disconnected: "Disconnected",
  reconnecting: "Reconnecting"
};
const SEND_COOLDOWN_MS = 400;
const EMOJI_OPTIONS = ["👀", "🥲", "🙄", "😂", "👍", "🤔", "👎", "🫡", "😁", "🤨"];
const ASSET_EMOJI_TOKEN_REGEX = /\[emo:([^\]]+)\]/g;
const STANDALONE_ASSET_EMOJI_TOKEN_REGEX = /^\s*\[emo:([^\]]+)\]\s*$/;

interface AssetEmojiOption {
  id: string;
  src: string;
  label: string;
  token: string;
}

const assetEmojiModules = import.meta.glob("../assets/img/*.png", {
  eager: true,
  import: "default"
}) as Record<string, string>;

const ASSET_EMOJI_OPTIONS: AssetEmojiOption[] = Object.entries(assetEmojiModules)
  .map(([path, src], index) => {
    const filename = path.split("/").pop() ?? `asset-${index}.png`;
    const rawName = filename.replace(/\.png$/i, "");
    const id = rawName.normalize("NFC");
    return {
      id,
      src,
      label: id,
      token: `[emo:${id}]`
    };
  })
  .sort((a, b) => a.label.localeCompare(b.label, "ko-KR"));

const ASSET_EMOJI_MAP = new Map(ASSET_EMOJI_OPTIONS.map((item) => [item.id, item]));

function getStandaloneAssetEmoji(text: string): AssetEmojiOption | null {
  const matched = STANDALONE_ASSET_EMOJI_TOKEN_REGEX.exec(text);
  if (!matched) {
    return null;
  }
  return ASSET_EMOJI_MAP.get(matched[1]) ?? null;
}

function renderMessageText(text: string): ReactNode {
  const result: ReactNode[] = [];
  let cursor = 0;

  ASSET_EMOJI_TOKEN_REGEX.lastIndex = 0;
  let matched = ASSET_EMOJI_TOKEN_REGEX.exec(text);
  while (matched) {
    const full = matched[0];
    const id = matched[1];
    const start = matched.index;
    const end = start + full.length;

    if (start > cursor) {
      result.push(<span key={`text-${cursor}`}>{text.slice(cursor, start)}</span>);
    }

    const asset = ASSET_EMOJI_MAP.get(id);
    if (asset) {
      result.push(
        <img
          key={`asset-${start}-${id}`}
          className="inline-asset-emoji"
          src={asset.src}
          alt={asset.label}
          title={asset.label}
        />
      );
    } else {
      result.push(<span key={`token-${start}`}>{full}</span>);
    }

    cursor = end;
    matched = ASSET_EMOJI_TOKEN_REGEX.exec(text);
  }

  if (cursor < text.length) {
    result.push(<span key={`text-tail-${cursor}`}>{text.slice(cursor)}</span>);
  }

  if (result.length === 0) {
    return text;
  }
  return result;
}

const MessageBubble = memo(function MessageBubble({
  message,
  isMine,
  correctedNow
}: {
  message: ChatMessage;
  isMine: boolean;
  correctedNow: number;
}) {
  const ageMs = Math.max(0, correctedNow - message.createdAt);
  const clampedAge = Math.min(ageMs, MESSAGE_TTL_MS);
  const secondsLeft = Math.max(0, Math.ceil((message.expiresAt - correctedNow) / 1000));
  const standaloneAssetEmoji = getStandaloneAssetEmoji(message.text);

  return (
    <article
      className={`message-card ${isMine ? "mine" : ""} ${standaloneAssetEmoji ? "asset-only" : ""}`}
      style={{
        animationDelay: `-${clampedAge}ms`,
        opacity: getOpacity(clampedAge)
      }}
    >
      <header>
        <strong>{message.nickname}</strong>
        <time>{new Date(message.createdAt).toLocaleTimeString("ko-KR", { hour12: false })}</time>
      </header>
      {standaloneAssetEmoji ? (
        <div className="message-asset-only">
          <img src={standaloneAssetEmoji.src} alt={standaloneAssetEmoji.label} title={standaloneAssetEmoji.label} />
        </div>
      ) : (
        <p className="message-text">{renderMessageText(message.text)}</p>
      )}
      <footer>{secondsLeft}s left</footer>
    </article>
  );
});

function findLatestSendError(errors: ErrorEvent[]): ErrorEvent | null {
  for (let i = errors.length - 1; i >= 0; i -= 1) {
    if (errors[i].event === "send_message") {
      return errors[i];
    }
  }
  return null;
}

export function ChatView({ store, onSend, onPruneExpired, onReconnect, onClearErrors }: ChatViewProps) {
  const [draft, setDraft] = useState("");
  const [renderNow, setRenderNow] = useState(() => Date.now());
  const [sendCooldownUntil, setSendCooldownUntil] = useState(0);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showAssetEmojiPicker, setShowAssetEmojiPicker] = useState(false);
  const [pendingAssetEmoji, setPendingAssetEmoji] = useState<AssetEmojiOption | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomSentinelRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const emojiToolsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setRenderNow(Date.now());
    }, 100);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (!(showEmojiPicker || showAssetEmojiPicker)) {
      return undefined;
    }
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      if (emojiToolsRef.current?.contains(target)) {
        return;
      }
      setShowEmojiPicker(false);
      setShowAssetEmojiPicker(false);
    };
    window.addEventListener("mousedown", handlePointerDown);
    return () => window.removeEventListener("mousedown", handlePointerDown);
  }, [showEmojiPicker, showAssetEmojiPicker]);

  const correctedNow = renderNow + store.clockOffsetMs;
  const remainingCooldownMs = Math.max(0, sendCooldownUntil - renderNow);
  const isSendCooldown = remainingCooldownMs > 0;
  const sendError = useMemo(() => findLatestSendError(store.errors), [store.errors]);
  const charCount = draft.trim().length;
  const isTyping = charCount > 0;
  const isAssetEmojiPending = pendingAssetEmoji !== null;
  const canSend =
    store.connection === "connected" && !isSendCooldown && (isAssetEmojiPending || charCount > 0);
  const messageFingerprint = useMemo(
    () => store.messages.map((item) => item.messageId).join("|"),
    [store.messages]
  );

  const sendCurrentDraft = useCallback(() => {
    if (store.connection !== "connected" || isSendCooldown) {
      return;
    }
    if (pendingAssetEmoji) {
      onSend(pendingAssetEmoji.token);
      setPendingAssetEmoji(null);
      setDraft("");
      setSendCooldownUntil(Date.now() + SEND_COOLDOWN_MS);
      return;
    }
    const next = draft.trim();
    if (next.length < 1) {
      return;
    }
    onSend(next);
    setDraft("");
    setSendCooldownUntil(Date.now() + SEND_COOLDOWN_MS);
  }, [draft, isSendCooldown, onSend, pendingAssetEmoji, store.connection]);

  const selectAssetEmoji = useCallback((assetEmoji: AssetEmojiOption) => {
    setPendingAssetEmoji(assetEmoji);
    setDraft("");
    setShowEmojiPicker(false);
    setShowAssetEmojiPicker(false);
  }, []);

  const insertTextAtCursor = useCallback((value: string) => {
    if (pendingAssetEmoji) {
      return;
    }
    const textarea = textareaRef.current;
    if (!textarea) {
      setDraft((current) => `${current}${value}`);
      return;
    }

    const selectionStart = textarea.selectionStart ?? draft.length;
    const selectionEnd = textarea.selectionEnd ?? draft.length;

    setDraft((current) => `${current.slice(0, selectionStart)}${value}${current.slice(selectionEnd)}`);

    window.requestAnimationFrame(() => {
      textarea.focus();
      const cursor = selectionStart + value.length;
      textarea.setSelectionRange(cursor, cursor);
    });
  }, [draft.length, pendingAssetEmoji]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    sendCurrentDraft();
  }

  function handleEditorKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendCurrentDraft();
    }
  }

  const handleMessageScroll = useCallback(() => {
    const container = messagesContainerRef.current;
    if (!container) {
      return;
    }
    const distanceToBottom = container.scrollHeight - (container.scrollTop + container.clientHeight);
    isNearBottomRef.current = distanceToBottom <= 72;
  }, []);

  useEffect(() => {
    onPruneExpired(correctedNow);
  }, [correctedNow, onPruneExpired]);

  useEffect(() => {
    if (!isNearBottomRef.current) {
      return;
    }
    bottomSentinelRef.current?.scrollIntoView({
      block: "end",
      behavior: "smooth"
    });
  }, [messageFingerprint]);

  return (
    <section className="panel chat-panel">
      <header className="chat-header">
        <div>
          <p className="eyebrow">VOLATILE CHAT</p>
        </div>
        <div className={`connection-badge ${store.connection}`}>{connectionLabelMap[store.connection]}</div>
      </header>

      {store.connection !== "connected" ? (
        <div className="status-strip">
          <span>연결이 불안정합니다. 다시 연결할 수 있습니다.</span>
          <button type="button" onClick={onReconnect}>
            재연결
          </button>
        </div>
      ) : null}

      {store.errors.length > 0 ? (
        <div className="error-strip" role="alert">
          <span>{store.errors[store.errors.length - 1].message}</span>
          <button type="button" onClick={onClearErrors}>
            닫기
          </button>
        </div>
      ) : null}

      <div className="chat-grid">
        <aside className="participants">
          <h2>참가자 ({store.participants.length})</h2>
          <ul>
            {store.participants.map((participant) => {
              const isMe = participant.clientId === store.client?.clientId;
              return (
                <li key={participant.clientId}>
                  <span>{participant.nickname}</span>
                  {isMe ? <em>you</em> : null}
                </li>
              );
            })}
          </ul>
        </aside>

        <main className="messages-wrap">
          <div className="messages" ref={messagesContainerRef} onScroll={handleMessageScroll}>
            {store.messages.length === 0 ? (
              <div className="empty-state">
                <p>아직 메시지가 없습니다.</p>
                <span>첫 메시지를 보내 대화를 시작하세요.</span>
              </div>
            ) : null}

            {store.messages.map((message) => (
              <div
                className={`message-row ${message.clientId === store.client?.clientId ? "mine" : "other"}`}
                key={message.messageId}
              >
                <MessageBubble
                  message={message}
                  correctedNow={correctedNow}
                  isMine={message.clientId === store.client?.clientId}
                />
              </div>
            ))}
            <div className="messages-sentinel" ref={bottomSentinelRef} />
          </div>

          <form className="composer" onSubmit={handleSubmit}>
            <div className="composer-toolbar">
              <div className="emoji-tools" ref={emojiToolsRef}>
                <div className="picker-anchor">
                  <button
                    type="button"
                    className="emoji-toggle"
                    aria-label="기본 이모지 선택"
                    aria-expanded={showEmojiPicker}
                    disabled={isAssetEmojiPending}
                    onClick={() =>
                      setShowEmojiPicker((value) => {
                        const nextValue = !value;
                        if (nextValue) {
                          setShowAssetEmojiPicker(false);
                        }
                        return nextValue;
                      })
                    }
                  >
                    😊
                  </button>
                  {showEmojiPicker ? (
                    <div className="emoji-picker" role="listbox" aria-label="emoji picker">
                      <div className="emoji-picker-section">
                        <p className="emoji-picker-title">기본 이모지</p>
                        <div className="emoji-grid">
                          {EMOJI_OPTIONS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              className="emoji-option"
                              onClick={() => insertTextAtCursor(emoji)}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
                <div className="picker-anchor">
                  <button
                    type="button"
                    className="emoji-toggle"
                    aria-label="에셋 이모티콘 선택"
                    aria-expanded={showAssetEmojiPicker}
                    onClick={() =>
                      setShowAssetEmojiPicker((value) => {
                        const nextValue = !value;
                        if (nextValue) {
                          setShowEmojiPicker(false);
                        }
                        return nextValue;
                      })
                    }
                  >
                    🖼️
                  </button>
                  {showAssetEmojiPicker ? (
                    <div className="emoji-picker emoticon-picker" role="listbox" aria-label="asset emoticon picker">
                      <div className="emoji-picker-section">
                        <p className="emoji-picker-title">에셋 이모티콘</p>
                        <div className="asset-emoji-grid">
                          {ASSET_EMOJI_OPTIONS.map((asset) => (
                            <button
                              key={asset.id}
                              type="button"
                              className="asset-emoji-option"
                              title={asset.label}
                              onClick={() => selectAssetEmoji(asset)}
                            >
                              <img src={asset.src} alt={asset.label} />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
            {pendingAssetEmoji ? (
              <div className="asset-preview" role="status" aria-live="polite">
                <img src={pendingAssetEmoji.src} alt={pendingAssetEmoji.label} />
                <div className="asset-preview-copy">
                  <strong>이모티콘 미리보기</strong>
                  <span>{pendingAssetEmoji.label}</span>
                </div>
                <button
                  type="button"
                  className="asset-preview-close"
                  aria-label="이모티콘 선택 취소"
                  onClick={() => setPendingAssetEmoji(null)}
                >
                  ×
                </button>
              </div>
            ) : null}
            <label htmlFor="draft" className="sr-only">
              메시지 입력
            </label>
            <textarea
              id="draft"
              ref={textareaRef}
              rows={2}
              maxLength={MAX_MESSAGE_LENGTH}
              value={draft}
              disabled={isAssetEmojiPending}
              onKeyDown={handleEditorKeyDown}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={
                isAssetEmojiPending
                  ? "이모티콘 단독 전송 모드입니다. X를 눌러 해제하세요."
                  : "메시지를 입력하세요. (최대 500자)"
              }
            />
            <div className="composer-footer">
              <span className={charCount > MAX_MESSAGE_LENGTH ? "over" : ""}>
                {isAssetEmojiPending ? "이모티콘 전송 준비됨" : `${charCount}/${MAX_MESSAGE_LENGTH}`}
              </span>
              <button type="submit" disabled={!canSend}>
                전송
              </button>
            </div>
            <div className="composer-hint">
              <span>
                {isSendCooldown
                  ? `전송 쿨다운 ${Math.max(0.1, remainingCooldownMs / 1000).toFixed(1)}s`
                  : isAssetEmojiPending
                    ? "이모티콘은 단독 메시지로 전송됩니다. Enter 전송 · X로 취소"
                  : isTyping
                    ? "입력 중..."
                    : "Enter 전송 · Shift+Enter 줄바꿈"}
              </span>
            </div>
            {sendError ? <p className="inline-error">{sendError.message}</p> : null}
          </form>
        </main>
      </div>
    </section>
  );
}
