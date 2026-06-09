const SUGGESTIONS_BLOCK_OPEN = "[[CHAT_SUGGESTIONS]]";
const SUGGESTIONS_BLOCK_CLOSE = "[[/CHAT_SUGGESTIONS]]";

function normalizeSuggestions(lines: string[]) {
  const unique = new Set<string>();
  const next: string[] = [];

  for (const line of lines) {
    const normalized = line.trim();
    if (!normalized || unique.has(normalized)) {
      continue;
    }
    unique.add(normalized);
    next.push(normalized);
  }

  return next;
}

export function decodeChatPromptConfig(rawPrompt: string | null | undefined) {
  const source = rawPrompt?.trim() ?? "";
  if (!source) {
    return {
      prompt: "",
      suggestedQuestions: [] as string[],
    };
  }

  const openIndex = source.indexOf(SUGGESTIONS_BLOCK_OPEN);
  const closeIndex = source.indexOf(SUGGESTIONS_BLOCK_CLOSE);
  if (openIndex === -1 || closeIndex === -1 || closeIndex < openIndex) {
    return {
      prompt: source,
      suggestedQuestions: [] as string[],
    };
  }

  const suggestionsBlock = source
    .slice(openIndex + SUGGESTIONS_BLOCK_OPEN.length, closeIndex)
    .trim();
  const suggestions = normalizeSuggestions(suggestionsBlock.split(/\r?\n/g));

  const prompt = source
    .slice(0, openIndex)
    .concat(source.slice(closeIndex + SUGGESTIONS_BLOCK_CLOSE.length))
    .trim();

  return {
    prompt,
    suggestedQuestions: suggestions,
  };
}

export function encodeChatPromptConfig(input: {
  prompt: string;
  suggestedQuestions?: string[] | string | null;
}) {
  const prompt = input.prompt.trim();
  const suggestionsRaw = Array.isArray(input.suggestedQuestions)
    ? input.suggestedQuestions
    : typeof input.suggestedQuestions === "string"
      ? input.suggestedQuestions.split(/\r?\n/g)
      : [];
  const suggestions = normalizeSuggestions(suggestionsRaw);

  if (suggestions.length === 0) {
    return prompt;
  }

  const block = [
    SUGGESTIONS_BLOCK_OPEN,
    ...suggestions,
    SUGGESTIONS_BLOCK_CLOSE,
  ].join("\n");

  return `${block}\n\n${prompt}`.trim();
}

