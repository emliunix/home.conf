// Default timeout guard for Pi shell tools (`bash`, `powershell`).
// Bans unbounded (infinite-timeout) shell tool calls by injecting a finite
// default timeout when the model omits `timeout`. Zero package imports so the
// file loads on both @earendil-works/pi-coding-agent and
// @mariozechner/pi-coding-agent.
//
// Optional environment overrides (seconds):
//   PI_BASH_DEFAULT_TIMEOUT  Default timeout when omitted (default: 180)
//   PI_BASH_MAX_TIMEOUT      Optional ceiling for explicit timeouts (default: none)

const DEFAULT_TIMEOUT_SECONDS = 180;
const SHELL_TOOLS = new Set(["bash", "powershell"]);

function parsePositiveSeconds(raw: string | undefined): number | undefined {
	if (!raw) return undefined;
	const parsed = Number(raw.trim());
	if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
	return parsed;
}

function getDefaultTimeoutSeconds(): number {
	return parsePositiveSeconds(process.env.PI_BASH_DEFAULT_TIMEOUT) ?? DEFAULT_TIMEOUT_SECONDS;
}

function getMaxTimeoutSeconds(): number | undefined {
	return parsePositiveSeconds(process.env.PI_BASH_MAX_TIMEOUT);
}

type AppliedTimeout = {
	kind: "default" | "capped";
	seconds: number;
	requested?: number;
};

export default function (pi: any) {
	const appliedByCallId = new Map<string, AppliedTimeout>();

	pi.on("tool_call", (event: any) => {
		if (!SHELL_TOOLS.has(event?.toolName)) return;
		if (!event.input || typeof event.input !== "object") return;

		const defaultSeconds = getDefaultTimeoutSeconds();
		const maxSeconds = getMaxTimeoutSeconds();
		const requested = event.input.timeout;

		if (appliedByCallId.size > 1000) {
			appliedByCallId.clear();
		}

		if (requested === undefined || requested === null) {
			const effective = maxSeconds !== undefined ? Math.min(defaultSeconds, maxSeconds) : defaultSeconds;
			event.input.timeout = effective;
			if (typeof event.toolCallId === "string") {
				appliedByCallId.set(event.toolCallId, { kind: "default", seconds: effective });
			}
			return;
		}

		if (
			maxSeconds !== undefined &&
			typeof requested === "number" &&
			Number.isFinite(requested) &&
			requested > maxSeconds
		) {
			event.input.timeout = maxSeconds;
			if (typeof event.toolCallId === "string") {
				appliedByCallId.set(event.toolCallId, { kind: "capped", seconds: maxSeconds, requested });
			}
		}
	});

	pi.on("tool_result", (event: any) => {
		if (typeof event?.toolCallId !== "string") return;
		const applied = appliedByCallId.get(event.toolCallId);
		if (!applied) return;
		appliedByCallId.delete(event.toolCallId);

		if (!event.isError || !Array.isArray(event.content)) return;
		const needle = `Command timed out after ${applied.seconds} seconds`;
		const hasTimeoutMessage = event.content.some(
			(part: any) => part?.type === "text" && typeof part.text === "string" && part.text.includes(needle),
		);
		if (!hasTimeoutMessage) return;

		const note =
			applied.kind === "default"
				? `[bash-timeout] Applied default ${applied.seconds}s timeout because \`timeout\` was omitted. Pass an explicit \`timeout\` (in seconds) if this command genuinely needs longer, or narrow/background it.`
				: `[bash-timeout] Requested timeout ${applied.requested}s was capped to ${applied.seconds}s (PI_BASH_MAX_TIMEOUT).`;

		return {
			content: [...event.content, { type: "text", text: note }],
		};
	});
}
