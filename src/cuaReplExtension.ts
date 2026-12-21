import sharp from "sharp";
import { Type } from "typebox";
import type { ImageContent, TextContent } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { buildCuaApiReference, buildCuaSystemPromptAddendum } from "./guidance.js";
import { CuaReplRuntime } from "./replRuntime.js";
import type { CuaRpcDispatcher } from "./types.js";

const IMAGE_JPEG_QUALITY = 80;

async function compressImageToJpeg(
  base64Data: string,
  fallbackMimeType: string,
): Promise<{ data: string; mimeType: string }> {
  try {
    const jpegBuffer = await sharp(Buffer.from(base64Data, "base64"))
      .jpeg({ quality: IMAGE_JPEG_QUALITY })
      .toBuffer();
    return {
      data: jpegBuffer.toString("base64"),
      mimeType: "image/jpeg",
    };
  } catch {
    return {
      data: base64Data,
      mimeType: fallbackMimeType,
    };
  }
}

export const CUA_REPL_TOOLS = [
  "cua_get_api_reference",
  "cua_run_code",
  "cua_reset",
] as const;

/**
 * First-party inline pi extension handle for the Windows CUA REPL backend.
 * Structurally compatible with `InlineExtension`.
 */
export interface CuaReplExtensionHandle {
  name: string;
  factory(pi: ExtensionAPI): void;
  setImageSupport(supported: boolean): void;
  dispose(): Promise<void>;
}

export interface CreateCuaReplExtensionOptions {
  dispatcher: CuaRpcDispatcher;
  runtime?: CuaReplRuntime;
  onContext?: (ctx: ExtensionContext) => void;
  log?: (line: string) => void;
}

const cuaRunCodeParams = Type.Object(
  {
    code: Type.String({
      description: "TypeScript or JavaScript snippet to execute in the persistent CUA REPL.",
    }),
    description: Type.String({
      description: "Concise human-readable description of what this script does.",
    }),
    timeoutMs: Type.Optional(
      Type.Number({
        description: "Optional execution timeout in milliseconds (clamped to 1000..600000, default 120000).",
      }),
    ),
  },
  { additionalProperties: false },
);

export function createCuaReplExtension(
  options: CreateCuaReplExtensionOptions,
): CuaReplExtensionHandle {
  const { dispatcher, onContext, log } = options;
  const runtime = options.runtime ?? new CuaReplRuntime(dispatcher, { log });
  let supportsImages = true;
  let disposePromise: Promise<void> | null = null;

  const syncContext = (ctx: ExtensionContext | undefined): void => {
    if (!ctx) return;
    onContext?.(ctx);
    const modelInput = ctx.model?.input;
    if (Array.isArray(modelInput)) {
      supportsImages = modelInput.includes("image");
    }
  };

  const dispose = (): Promise<void> => {
    if (disposePromise) return disposePromise;
    disposePromise = (async () => {
      try {
        await runtime.dispose();
      } finally {
        await dispatcher.dispose();
      }
    })();
    return disposePromise;
  };

  return {
    name: "pi-cua-driver",
    setImageSupport(supported: boolean) {
      supportsImages = supported;
    },
    dispose,
    factory(pi: ExtensionAPI) {
      pi.on("session_start", (_event, ctx) => {
        syncContext(ctx);
      });

      pi.on("model_select", (_event, ctx) => {
        syncContext(ctx);
      });

      pi.on("before_agent_start", (event, ctx) => {
        syncContext(ctx);
        return {
          systemPrompt: `${event.systemPrompt}\n\n${buildCuaSystemPromptAddendum(dispatcher.getCapabilities())}`,
        };
      });

      pi.on("session_shutdown", async () => {
        await dispose();
      });

      pi.registerTool({
        name: "cua_get_api_reference",
        label: "CUA API Reference",
        description:
          "Return the full Windows CUA REPL API reference, active session capabilities, and error-handling guidance. Call this before your first `cua_run_code` call.",
        promptSnippet: "Read the Windows CUA REPL API reference and active capabilities",
        promptGuidelines: [
          "Call cua_get_api_reference before your first cua_run_code call.",
        ],
        parameters: Type.Object({}, { additionalProperties: false }),
        async execute() {
          const text = buildCuaApiReference(dispatcher.getCapabilities());
          return {
            content: [{ type: "text", text }],
            details: {},
          };
        },
      });

      pi.registerTool({
        name: "cua_run_code",
        label: "Run CUA Code",
        description:
          "Execute TypeScript/JavaScript in the persistent CUA REPL with top-level await, the `cua` automation API, and `inspect(...values)` for text and screenshots.",
        promptSnippet: "Run persistent TypeScript automation code via the Windows CUA REPL",
        promptGuidelines: [
          "Reuse top-level variables (`app`, `win`, etc.) across cua_run_code calls instead of re-discovering windows unnecessarily.",
          "Pass text, objects, or CuaProgramImage screenshots to inspect(...values) to return them from cua_run_code.",
          "Prefer win.getAccessibilityTree({ showDiff: true }) on follow-up checks and UIA win.click(elementId) / win.setValue(elementId, value) over guessing pixel coordinates.",
        ],
        executionMode: "sequential",
        parameters: cuaRunCodeParams,
        async execute(_toolCallId, params, signal, _onUpdate, ctx) {
          syncContext(ctx);
          log?.(`[cua-repl] run: ${params.description}`);
          const result = await runtime.runCode(params.code, {
            timeoutMs: params.timeoutMs,
            signal,
            includeImages: supportsImages,
          });

          const content: Array<TextContent | ImageContent> = [];
          const suppressedCount = result.suppressedImages ?? 0;
          const totalImages = result.images.length + suppressedCount;

          if (result.textOutputs.length > 0) {
            content.push({
              type: "text",
              text: result.textOutputs.join("\n"),
            });
          }

          if (result.truncatedText) {
            content.push({
              type: "text",
              text: "[Notice] Text output exceeded the 64 KB per-call budget and was truncated.",
            });
          }

          if (supportsImages && result.images.length > 0) {
            const encoded = await Promise.all(
              result.images.map((img) => compressImageToJpeg(img.data, img.mimeType)),
            );
            for (const img of encoded) {
              content.push({
                type: "image",
                data: img.data,
                mimeType: img.mimeType,
              });
            }
          } else if (!supportsImages && totalImages > 0) {
            content.push({
              type: "text",
              text: `[Notice] ${totalImages} screenshot(s) were passed to inspect(), but the active model does not support image input. Use getAccessibilityTree() or text inspection instead.`,
            });
          }

          if (result.droppedImages > 0) {
            content.push({
              type: "text",
              text: `[Notice] ${result.droppedImages} additional image(s) were dropped (maximum 8 images per call).`,
            });
          }

          if (!result.ok) {
            const firstLine = (result.error ?? "CUA REPL script failed").split(/\r?\n/, 1)[0]?.slice(0, 180);
            log?.(`[cua-repl] error: ${firstLine}`);
            content.push({
              type: "text",
              text: `Error: ${result.error ?? "CUA REPL script failed"}`,
            });
          }

          if (content.length === 0) {
            content.push({
              type: "text",
              text: "(completed with no output; call inspect(...) to display values or screenshots)",
            });
          }

          return {
            content,
            details: {
              ok: result.ok,
              description: params.description,
              timedOut: Boolean(result.timedOut),
              imageCount: totalImages,
              imagesAttached: supportsImages ? result.images.length : 0,
              truncatedText: result.truncatedText,
              droppedImages: result.droppedImages,
            },
          };
        },
      });

      pi.registerTool({
        name: "cua_reset",
        label: "Reset CUA REPL",
        description:
          "Terminate and restart the persistent CUA REPL worker, clearing all saved variables and handles.",
        promptSnippet: "Reset the persistent CUA REPL worker and clear all variables",
        executionMode: "sequential",
        parameters: Type.Object({}, { additionalProperties: false }),
        async execute() {
          log?.("[cua-repl] reset");
          await runtime.reset();
          await dispatcher.reset?.();
          return {
            content: [
              {
                type: "text",
                text: "CUA REPL has been reset. All prior variables and handles (`app`, `win`, etc.) were cleared. Re-acquire any app or window handle via `cua.getApp(...)` and `app.getWindow(...)` before acting.",
              },
            ],
            details: { reset: true },
          };
        },
      });
    },
  };
}
