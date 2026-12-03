export type LlmRole = 'system' | 'user' | 'assistant' | 'tool';

export type LlmContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface OpenAiToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface LlmMessage {
  role: LlmRole;
  content: string | LlmContentPart[] | null;
  tool_calls?: OpenAiToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface ToolDeclarationInput {
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
}

export interface OpenAiToolDefinition {
  type: 'function';
  function: {
    name: string;
    description?: string;
    parameters: Record<string, unknown>;
  };
}

export interface LlmCompletionResult {
  text: string;
  toolCalls: OpenAiToolCall[];
  finishReason?: string;
}

export type FreeLlmErrorCode =
  | 'LLM_NOT_CONFIGURED'
  | 'RATE_LIMITED'
  | 'SERVICE_UNAVAILABLE'
  | 'REQUEST_TIMEOUT'
  | 'UPSTREAM_ERROR';

export class FreeLlmError extends Error {
  status: number;
  code: FreeLlmErrorCode;
  retryable: boolean;

  constructor(
    status: number,
    code: FreeLlmErrorCode,
    message: string,
    retryable = false
  ) {
    super(message);
    this.name = 'FreeLlmError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

const DEFAULT_TIMEOUT_MS = 35000;
const MAX_RETRY_ATTEMPTS = 3;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getFreeLlmConfig(): {
  endpointUrl: string;
  apiKey: string;
  timeoutMs: number;
} {
  const rawBase = (process.env.FREELLMAPI_BASE_URL || '').trim();
  const apiKey = (process.env.FREELLMAPI_API_KEY || '').trim();

  if (!rawBase || rawBase === 'MY_FREELLMAPI_BASE_URL') {
    throw new FreeLlmError(
      503,
      'LLM_NOT_CONFIGURED',
      'FREELLMAPI_BASE_URL is not configured in server environment variables.'
    );
  }
  if (!apiKey || apiKey === 'MY_FREELLMAPI_API_KEY') {
    throw new FreeLlmError(
      503,
      'LLM_NOT_CONFIGURED',
      'FREELLMAPI_API_KEY is not configured in server environment variables.'
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(rawBase);
  } catch {
    throw new FreeLlmError(
      503,
      'LLM_NOT_CONFIGURED',
      'FREELLMAPI_BASE_URL is not a valid HTTP/HTTPS URL.'
    );
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new FreeLlmError(
      503,
      'LLM_NOT_CONFIGURED',
      'FREELLMAPI_BASE_URL must use https:// or http://.'
    );
  }

  // Normalize base URL so both https://host and https://host/v1 resolve cleanly to /v1/chat/completions
  let cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (cleanPath.endsWith('/chat/completions')) {
    cleanPath = cleanPath.slice(0, -'/chat/completions'.length);
  }
  if (cleanPath.endsWith('/v1')) {
    cleanPath = cleanPath.slice(0, -'/v1'.length);
  }

  const endpointUrl = `${parsed.origin}${cleanPath}/v1/chat/completions`;
  const parsedTimeout = Number(process.env.FREELLMAPI_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(parsedTimeout) && parsedTimeout >= 5000
      ? Math.min(parsedTimeout, 120000)
      : DEFAULT_TIMEOUT_MS;

  return { endpointUrl, apiKey, timeoutMs };
}

export function getFreeLlmConfigStatus():
  | { configured: true; endpointUrl: string; timeoutMs: number }
  | { configured: false; message: string } {
  try {
    const cfg = getFreeLlmConfig();
    return { configured: true, endpointUrl: cfg.endpointUrl, timeoutMs: cfg.timeoutMs };
  } catch (err) {
    return {
      configured: false,
      message:
        err instanceof Error
          ? err.message
          : 'FreeLLMAPI server environment variables are not configured.',
    };
  }
}

function normalizeJsonSchemaNode(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map((item) => normalizeJsonSchemaNode(item));
  }
  if (!node || typeof node !== 'object') {
    return node;
  }

  const record = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(record)) {
    if (key === 'type' && typeof value === 'string') {
      const lower = value.toLowerCase();
      out[key] = lower;
    } else if (key === 'properties' && value && typeof value === 'object') {
      const props: Record<string, unknown> = {};
      for (const [propKey, propVal] of Object.entries(value as Record<string, unknown>)) {
        props[propKey] = normalizeJsonSchemaNode(propVal);
      }
      out[key] = props;
    } else if (key === 'items') {
      out[key] = normalizeJsonSchemaNode(value);
    } else {
      out[key] = normalizeJsonSchemaNode(value);
    }
  }

  return out;
}

export function toOpenAiTools(declarations: ToolDeclarationInput[]): OpenAiToolDefinition[] {
  return declarations.map((decl) => ({
    type: 'function',
    function: {
      name: decl.name,
      ...(decl.description ? { description: decl.description } : {}),
      parameters: (decl.parameters
        ? normalizeJsonSchemaNode(decl.parameters)
        : { type: 'object', properties: {} }) as Record<string, unknown>,
    },
  }));
}

function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const seconds = Number(headerVal.trim());
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, 8000);
  }
  return null;
}

function mapStatusToError(status: number, detail: string): FreeLlmError {
  if (status === 429) {
    return new FreeLlmError(
      429,
      'RATE_LIMITED',
      detail || 'FreeLLMAPI rate limit reached (429). Please try again shortly.',
      true
    );
  }
  if (status === 503 || status === 502) {
    return new FreeLlmError(
      503,
      'SERVICE_UNAVAILABLE',
      detail || 'FreeLLMAPI service temporarily unavailable (503).',
      true
    );
  }
  if (status === 504) {
    return new FreeLlmError(
      504,
      'REQUEST_TIMEOUT',
      detail || 'FreeLLMAPI upstream request timed out (504).',
      true
    );
  }
  return new FreeLlmError(
    status >= 400 ? status : 502,
    'UPSTREAM_ERROR',
    detail || `FreeLLMAPI returned HTTP ${status}.`,
    false
  );
}

async function readErrorDetail(res: Response): Promise<string> {
  try {
    const raw = await res.text();
    if (!raw) return `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(raw) as {
        error?: string | { message?: string };
        message?: string;
      };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
      if (parsed.error && typeof parsed.error === 'object' && parsed.error.message) {
        return String(parsed.error.message).trim();
      }
      if (parsed.message) {
        return String(parsed.message).trim();
      }
    } catch {
      // Plain text error body
    }
    return raw.slice(0, 300);
  } catch {
    return `HTTP ${res.status}`;
  }
}

function extractMessageText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && 'text' in part) {
          return String((part as { text?: unknown }).text || '');
        }
        return '';
      })
      .join('');
  }
  return '';
}

function normalizeToolCalls(rawCalls: unknown): OpenAiToolCall[] {
  if (!Array.isArray(rawCalls)) return [];
  const normalized: OpenAiToolCall[] = [];
  for (let i = 0; i < rawCalls.length; i++) {
    const item = rawCalls[i] as {
      id?: string;
      type?: string;
      function?: { name?: string; arguments?: unknown };
    };
    const name = String(item?.function?.name || '').trim();
    if (!name) continue;
    const rawArgs = item?.function?.arguments;
    const argsStr =
      typeof rawArgs === 'string'
        ? rawArgs
        : rawArgs && typeof rawArgs === 'object'
        ? JSON.stringify(rawArgs)
        : '{}';
    normalized.push({
      id: item?.id ? String(item.id) : `call_${Date.now()}_${i}`,
      type: 'function',
      function: {
        name,
        arguments: argsStr,
      },
    });
  }
  return normalized;
}

export async function callFreeLlmCompletion(params: {
  messages: LlmMessage[];
  tools?: OpenAiToolDefinition[];
  responseFormatJson?: boolean;
  temperature?: number;
}): Promise<LlmCompletionResult> {
  const { endpointUrl, apiKey, timeoutMs } = getFreeLlmConfig();

  const body: Record<string, unknown> = {
    model: 'auto',
    messages: params.messages,
    stream: false,
  };
  if (typeof params.temperature === 'number') {
    body.temperature = params.temperature;
  }
  if (params.tools && params.tools.length > 0) {
    body.tools = params.tools;
    body.tool_choice = 'auto';
  }
  if (params.responseFormatJson) {
    body.response_format = { type: 'json_object' };
  }

  let lastError: unknown;

  for (let attempt = 0; attempt < MAX_RETRY_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      const backoffMs = Math.min(1000 * Math.pow(2, attempt - 1), 4000) + Math.floor(Math.random() * 300);
      await sleep(backoffMs);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const detail = await readErrorDetail(res);
        const mapped = mapStatusToError(res.status, detail);
        if (isRetryableHttpStatus(res.status) && attempt < MAX_RETRY_ATTEMPTS - 1) {
          lastError = mapped;
          const retryAfter = parseRetryAfterMs(res.headers.get('retry-after'));
          if (retryAfter) {
            await sleep(retryAfter);
          }
          continue;
        }
        throw mapped;
      }

      const payload = (await res.json()) as {
        choices?: Array<{
          finish_reason?: string;
          message?: {
            content?: unknown;
            tool_calls?: unknown;
          };
        }>;
        error?: string | { message?: string };
      };

      if (payload.error && (!payload.choices || payload.choices.length === 0)) {
        const errMsg =
          typeof payload.error === 'string'
            ? payload.error
            : payload.error.message || 'FreeLLMAPI error';
        throw new FreeLlmError(502, 'UPSTREAM_ERROR', errMsg, false);
      }

      const choice = payload.choices?.[0];
      return {
        text: extractMessageText(choice?.message?.content),
        toolCalls: normalizeToolCalls(choice?.message?.tool_calls),
        finishReason: choice?.finish_reason,
      };
    } catch (err) {
      if (err instanceof FreeLlmError) {
        lastError = err;
        if (err.retryable && attempt < MAX_RETRY_ATTEMPTS - 1) {
          continue;
        }
        throw err;
      }

      const isAbort =
        err instanceof Error &&
        (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));

      if (isAbort) {
        const timeoutErr = new FreeLlmError(
          504,
          'REQUEST_TIMEOUT',
          'FreeLLMAPI request timed out. Please try again.',
          true
        );
        lastError = timeoutErr;
        if (attempt < MAX_RETRY_ATTEMPTS - 1) {
          continue;
        }
        throw timeoutErr;
      }

      const networkErr = new FreeLlmError(
        503,
        'SERVICE_UNAVAILABLE',
        err instanceof Error ? err.message : 'Failed to reach FreeLLMAPI.',
        true
      );
      lastError = networkErr;
      if (attempt < MAX_RETRY_ATTEMPTS - 1) {
        continue;
      }
      throw networkErr;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new FreeLlmError(503, 'SERVICE_UNAVAILABLE', 'FreeLLMAPI request failed.');
}

export async function streamFreeLlmCompletion(params: {
  messages: LlmMessage[];
  tools?: OpenAiToolDefinition[];
  onToken?: (deltaText: string) => void;
}): Promise<LlmCompletionResult> {
  const { endpointUrl, apiKey, timeoutMs } = getFreeLlmConfig();

  const body: Record<string, unknown> = {
    model: 'auto',
    messages: params.messages,
    stream: true,
  };
  if (params.tools && params.tools.length > 0) {
    body.tools = params.tools;
    body.tool_choice = 'auto';
  }

  let lastError: unknown;

  for (let attempt = 0; attempt < MAX_RETRY_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      const backoffMs = Math.min(1000 * Math.pow(2, attempt - 1), 4000) + Math.floor(Math.random() * 300);
      await sleep(backoffMs);
    }

    const controller = new AbortController();
    let timer = setTimeout(() => controller.abort(), timeoutMs);
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), timeoutMs);
    };

    let emittedAnyTokens = false;

    try {
      const res = await fetch(endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const detail = await readErrorDetail(res);
        const mapped = mapStatusToError(res.status, detail);
        if (isRetryableHttpStatus(res.status) && attempt < MAX_RETRY_ATTEMPTS - 1) {
          lastError = mapped;
          const retryAfter = parseRetryAfterMs(res.headers.get('retry-after'));
          if (retryAfter) {
            await sleep(retryAfter);
          }
          continue;
        }
        throw mapped;
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();

      // If router responded with regular JSON instead of SSE, handle gracefully
      if (!contentType.includes('text/event-stream') || !res.body) {
        const payload = (await res.json()) as {
          choices?: Array<{
            finish_reason?: string;
            message?: {
              content?: unknown;
              tool_calls?: unknown;
            };
          }>;
        };
        const choice = payload.choices?.[0];
        const text = extractMessageText(choice?.message?.content);
        const toolCalls = normalizeToolCalls(choice?.message?.tool_calls);
        if (text && toolCalls.length === 0 && params.onToken) {
          params.onToken(text);
        }
        return {
          text,
          toolCalls,
          finishReason: choice?.finish_reason,
        };
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let fullText = '';
      let finishReason: string | undefined;
      const toolCallsByIndex = new Map<
        number,
        { id: string; name: string; arguments: string }
      >();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        resetTimer();

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || line.startsWith(':')) continue;
          if (!line.startsWith('data:')) continue;

          const dataStr = line.slice('data:'.length).trim();
          if (dataStr === '[DONE]') {
            break;
          }

          let parsed: {
            choices?: Array<{
              finish_reason?: string | null;
              delta?: {
                content?: unknown;
                tool_calls?: Array<{
                  index?: number;
                  id?: string;
                  function?: { name?: string; arguments?: string };
                }>;
              };
              message?: {
                content?: unknown;
                tool_calls?: unknown;
              };
            }>;
            error?: string | { message?: string };
          };

          try {
            parsed = JSON.parse(dataStr);
          } catch {
            continue;
          }

          if (parsed.error && (!parsed.choices || parsed.choices.length === 0)) {
            const errMsg =
              typeof parsed.error === 'string'
                ? parsed.error
                : parsed.error.message || 'Streaming error from FreeLLMAPI';
            throw new FreeLlmError(502, 'UPSTREAM_ERROR', errMsg, !emittedAnyTokens);
          }

          const choice = parsed.choices?.[0];
          if (!choice) continue;

          if (choice.finish_reason) {
            finishReason = choice.finish_reason;
          }

          // Handle delta tool calls
          const deltaCalls = choice.delta?.tool_calls;
          if (Array.isArray(deltaCalls)) {
            for (let i = 0; i < deltaCalls.length; i++) {
              const tc = deltaCalls[i];
              const idx = typeof tc.index === 'number' ? tc.index : i;
              const existing = toolCallsByIndex.get(idx) || {
                id: tc.id || `call_${Date.now()}_${idx}`,
                name: '',
                arguments: '',
              };
              if (tc.id) existing.id = tc.id;
              if (tc.function?.name) existing.name += tc.function.name;
              if (typeof tc.function?.arguments === 'string') {
                existing.arguments += tc.function.arguments;
              }
              toolCallsByIndex.set(idx, existing);
            }
          }

          // Some SSE adapters send complete message on final chunk
          if (choice.message?.tool_calls && toolCallsByIndex.size === 0) {
            const completeCalls = normalizeToolCalls(choice.message.tool_calls);
            completeCalls.forEach((tc, idx) => {
              toolCallsByIndex.set(idx, {
                id: tc.id,
                name: tc.function.name,
                arguments: tc.function.arguments,
              });
            });
          }

          const deltaText = extractMessageText(choice.delta?.content);
          if (deltaText) {
            fullText += deltaText;
            if (toolCallsByIndex.size === 0 && params.onToken) {
              emittedAnyTokens = true;
              params.onToken(deltaText);
            }
          } else if (!fullText && choice.message?.content) {
            const msgText = extractMessageText(choice.message.content);
            if (msgText) {
              fullText = msgText;
              if (toolCallsByIndex.size === 0 && params.onToken) {
                emittedAnyTokens = true;
                params.onToken(msgText);
              }
            }
          }
        }
      }

      const toolCalls: OpenAiToolCall[] = Array.from(toolCallsByIndex.entries())
        .sort(([a], [b]) => a - b)
        .map(([, tc]) => ({
          id: tc.id,
          type: 'function' as const,
          function: {
            name: tc.name,
            arguments: tc.arguments || '{}',
          },
        }))
        .filter((tc) => Boolean(tc.function.name));

      return {
        text: fullText,
        toolCalls,
        finishReason,
      };
    } catch (err) {
      if (err instanceof FreeLlmError) {
        lastError = err;
        if (!emittedAnyTokens && err.retryable && attempt < MAX_RETRY_ATTEMPTS - 1) {
          continue;
        }
        throw err;
      }

      const isAbort =
        err instanceof Error &&
        (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));

      if (isAbort) {
        const timeoutErr = new FreeLlmError(
          504,
          'REQUEST_TIMEOUT',
          'FreeLLMAPI stream timed out. Please try again.',
          !emittedAnyTokens
        );
        lastError = timeoutErr;
        if (!emittedAnyTokens && attempt < MAX_RETRY_ATTEMPTS - 1) {
          continue;
        }
        throw timeoutErr;
      }

      const networkErr = new FreeLlmError(
        503,
        'SERVICE_UNAVAILABLE',
        err instanceof Error ? err.message : 'Failed to stream from FreeLLMAPI.',
        !emittedAnyTokens
      );
      lastError = networkErr;
      if (!emittedAnyTokens && attempt < MAX_RETRY_ATTEMPTS - 1) {
        continue;
      }
      throw networkErr;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new FreeLlmError(503, 'SERVICE_UNAVAILABLE', 'FreeLLMAPI streaming request failed.');
}
