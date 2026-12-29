import { useCallback, useEffect, useRef, useState } from "react";

import {
  AiRequestError,
  streamChatCompletion,
  type AiMessage,
} from "../../../services/ai/aiClient";
import { getAiConfig } from "../../../services/ai/aiConfig";
import {
  beginAiRequest,
  type AiRequestLease,
} from "../../../services/ai/aiRequestCoordinator";

export type OptimizeState<T> =
  | { name: "idle" }
  | { name: "running"; parsed: T; raw: string; thinking: boolean }
  | { name: "done"; parsed: T; raw: string }
  | { name: "error"; message: string; showSettingsLink: boolean };

const SETTINGS_ERROR_KINDS = new Set([
  "auth",
  "bad_request",
  "network",
  "timeout",
]);

const STREAM_FLUSH_MS = 80;

export function useOptimizeRun<T>(
  parse: (raw: string) => T,
  options?: { isolated?: boolean },
) {
  const isolated = options?.isolated ?? false;
  const [state, setState] = useState<OptimizeState<T>>({ name: "idle" });
  const [reasoning, setReasoning] = useState("");
  const [thinkingMs, setThinkingMs] = useState(0);
  const thinkStartRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const leaseRef = useRef<AiRequestLease | null>(null);
  const flushTimerRef = useRef<number | null>(null);

  const clearFlushTimer = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      clearFlushTimer();
      abortRef.current?.abort();
      leaseRef.current?.release();
    },
    [clearFlushTimer],
  );

  const start = useCallback(
    async (
      messages: AiMessage[],
      runOptions?: { allowThinking?: boolean; temperature?: number },
    ) => {
      clearFlushTimer();
      abortRef.current?.abort();
      leaseRef.current?.release();
      const lease = isolated ? null : beginAiRequest();
      const controller = lease ? lease.controller : new AbortController();
      leaseRef.current = lease;
      abortRef.current = controller;

      let raw = "";
      let reasoningBuf = "";
      let reasoningDirty = false;
      let deltaDirty = false;
      let hasFlushedReasoning = false;
      let hasFlushedDelta = false;
      let lastFlushAt = 0;

      setReasoning("");
      setThinkingMs(0);
      thinkStartRef.current = 0;
      // 被顶替的旧运行不许再改状态：它的 abort 异常会晚于新运行的
      // setState 落地，否则会把刚开始的 running 刷回 idle
      const isCurrent = () =>
        abortRef.current === controller && (!lease || lease.isCurrent());
      const stillOwned = () => abortRef.current === controller;
      setState({
        name: "running",
        parsed: parse(""),
        raw: "",
        thinking: false,
      });

      const flushStream = () => {
        clearFlushTimer();
        if (!isCurrent()) return;
        lastFlushAt = Date.now();
        if (reasoningDirty) {
          reasoningDirty = false;
          hasFlushedReasoning = true;
          if (thinkStartRef.current) {
            setThinkingMs(Date.now() - thinkStartRef.current);
          }
          setReasoning(reasoningBuf);
          if (!deltaDirty && !hasFlushedDelta) {
            setState((prev) =>
              prev.name === "running" && !prev.thinking
                ? { ...prev, thinking: true }
                : prev,
            );
          }
        }
        if (deltaDirty) {
          deltaDirty = false;
          hasFlushedDelta = true;
          const parsed = parse(raw);
          const snapshot = raw;
          setState((prev) =>
            prev.name === "running"
              ? { name: "running", parsed, raw: snapshot, thinking: false }
              : prev,
          );
        }
      };

      const scheduleFlush = (immediate: boolean) => {
        if (immediate || Date.now() - lastFlushAt >= STREAM_FLUSH_MS) {
          flushStream();
          return;
        }
        if (flushTimerRef.current === null) {
          flushTimerRef.current = window.setTimeout(
            flushStream,
            STREAM_FLUSH_MS,
          );
        }
      };

      try {
        await streamChatCompletion({
          config: getAiConfig(),
          messages,
          signal: controller.signal,
          allowThinking: runOptions?.allowThinking,
          temperature: runOptions?.temperature,
          onReasoning: (delta) => {
            if (!isCurrent()) return;
            if (!thinkStartRef.current) thinkStartRef.current = Date.now();
            reasoningBuf += delta;
            reasoningDirty = true;
            // 首条思考立即落地，后续高频 token 按 80ms 合并渲染
            scheduleFlush(!hasFlushedReasoning);
          },
          onDelta: (delta) => {
            if (!isCurrent()) return;
            // 正文一来就说明思考结束，冻住耗时
            if (thinkStartRef.current) {
              setThinkingMs(Date.now() - thinkStartRef.current);
              thinkStartRef.current = 0;
            }
            raw += delta;
            deltaDirty = true;
            // 首条正文立即切换状态，避免思考态滞后
            scheduleFlush(!hasFlushedDelta);
          },
        });
        if (!isCurrent()) return;
        clearFlushTimer();
        if (reasoningDirty) setReasoning(reasoningBuf);
        setState({ name: "done", parsed: parse(raw), raw });
      } catch (error) {
        // 全局协调器取消了本请求时，仍要把本面板从 running 收回 idle；
        // 但同一面板已经启动新请求时，旧请求不能碰新状态或清掉新请求的定时器。
        if (!stillOwned()) return;
        clearFlushTimer();
        if (error instanceof AiRequestError && error.kind === "aborted") {
          setState({ name: "idle" });
          return;
        }
        const failure =
          error instanceof AiRequestError
            ? error
            : new AiRequestError("network", "请求失败，请稍后重试");
        setState({
          name: "error",
          message: failure.message,
          showSettingsLink: SETTINGS_ERROR_KINDS.has(failure.kind),
        });
      }
    },
    [parse, isolated, clearFlushTimer],
  );

  const cancel = useCallback(() => {
    clearFlushTimer();
    abortRef.current?.abort();
    leaseRef.current?.release();
    setState({ name: "idle" });
  }, [clearFlushTimer]);

  return { state, reasoning, thinkingMs, start, cancel };
}
