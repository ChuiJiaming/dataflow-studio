import { createOpenAI } from "@ai-sdk/openai";
import { generateText } from "ai";

type GenerateWithGatewayInput = {
  apiBaseUrl: string;
  apiKey: string;
  modelId: string;
  prompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  abortSignal?: AbortSignal;
};

type GenerateWithGatewayOutput = {
  text: string;
  apiMode: "responses" | "chat";
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    usageAvailable: boolean;
  };
};

export async function generateWithOpenAICompatibleGateway(
  input: GenerateWithGatewayInput
): Promise<GenerateWithGatewayOutput> {
  const openai = createOpenAI({
    baseURL: input.apiBaseUrl,
    apiKey: input.apiKey,
    name: "openai-compatible-gateway",
  });

  try {
    const response = await generateText({
      model: openai(input.modelId),
      prompt: input.prompt,
      temperature: input.temperature,
      maxOutputTokens: input.maxOutputTokens,
      abortSignal: input.abortSignal,
    });

    return {
      text: response.text,
      apiMode: "responses",
      usage: {
        inputTokens: response.usage.inputTokens ?? 0,
        outputTokens: response.usage.outputTokens ?? 0,
        totalTokens:
          response.usage.totalTokens ??
          (response.usage.inputTokens ?? 0) + (response.usage.outputTokens ?? 0),
        usageAvailable:
          typeof response.usage.inputTokens === "number" ||
          typeof response.usage.outputTokens === "number" ||
          typeof response.usage.totalTokens === "number",
      },
    };
  } catch (primaryError) {
    try {
      const response = await generateText({
        model: openai.chat(input.modelId),
        prompt: input.prompt,
        temperature: input.temperature,
        maxOutputTokens: input.maxOutputTokens,
        abortSignal: input.abortSignal,
      });

      return {
        text: response.text,
        apiMode: "chat",
        usage: {
          inputTokens: response.usage.inputTokens ?? 0,
          outputTokens: response.usage.outputTokens ?? 0,
          totalTokens:
            response.usage.totalTokens ??
            (response.usage.inputTokens ?? 0) + (response.usage.outputTokens ?? 0),
          usageAvailable:
            typeof response.usage.inputTokens === "number" ||
            typeof response.usage.outputTokens === "number" ||
            typeof response.usage.totalTokens === "number",
        },
      };
    } catch {
      throw primaryError;
    }
  }
}
