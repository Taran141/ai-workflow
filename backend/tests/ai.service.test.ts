import { AiService } from "../src/services/ai.service";

/** Makes the service believe an OpenAI client is configured and returns `response` as the model output. */
const withModelResponse = (response: () => unknown) => {
  const service = new AiService();
  Object.assign(service, {
    openAiClient: {},
    generateWithOpenAi: async () => response()
  });
  return service;
};

describe("AiService", () => {
  it("normalises untrusted model output", async () => {
    const service = withModelResponse(() => ({
      title: "Onboarding",
      stages: [
        { name: "Second", order: 2, tasks: [{ title: "Do B", priority: "HIGH", daysFromNow: "4" }] },
        {
          name: "First",
          order: 1,
          tasks: [
            { title: "Do A", priority: "Urgent!!", daysFromNow: -10 },
            { title: "Do C", priority: " Low ", daysFromNow: 99999 }
          ]
        }
      ],
      automationRules: "not-an-array"
    }));

    const result = await service.generateWorkflow("anything");

    expect(result.stages.map((stage) => `${stage.order}:${stage.name}`)).toEqual(["1:First", "2:Second"]);
    expect(result.stages[0].tasks).toEqual([
      expect.objectContaining({ title: "Do A", priority: "medium", daysFromNow: 0 }),
      expect.objectContaining({ title: "Do C", priority: "low", daysFromNow: 365 })
    ]);
    expect(result.stages[1].tasks[0]).toEqual(expect.objectContaining({ priority: "high", daysFromNow: 4 }));
    expect(result.automationRules).toEqual([]);
  });

  it("keeps only automation rules the engine can run", async () => {
    const result = await withModelResponse(() => ({
      stages: [{ name: "Only", order: 1, tasks: [] }],
      automationRules: [
        { trigger: " Stage.Completed ", action: "notify.owner" },
        { trigger: "documents.verified", action: "notify.owner" },
        { trigger: "task.completed", action: "send.fax" },
        "garbage"
      ]
    })).generateWorkflow("anything");

    expect(result.automationRules).toEqual([{ trigger: "stage.completed", action: "notify.owner" }]);
  });

  it("falls back to the template when the output has the wrong shape", async () => {
    const result = await withModelResponse(() => ({ title: "x", stages: [] })).generateWorkflow("Create employee onboarding workflow");
    expect(result.stages.length).toBeGreaterThan(0);
  });

  it("falls back to the template when the provider fails", async () => {
    const result = await withModelResponse(() => {
      throw new Error("provider down");
    }).generateWorkflow("Create employee onboarding workflow");
    expect(result.stages.length).toBeGreaterThan(0);
  });

  it("retries Gemini once when it is overloaded, and only then", async () => {
    const generateContent = jest.fn();
    const service = new AiService();
    Object.assign(service, { geminiClient: { getGenerativeModel: () => ({ generateContent }) } });
    const answer = { response: { text: () => JSON.stringify({ title: "Refunds", stages: [{ name: "Intake", order: 1, tasks: [] }] }) } };

    generateContent.mockRejectedValueOnce(Object.assign(new Error("overloaded"), { status: 503 })).mockResolvedValueOnce(answer);
    expect((await service.generateWorkflow("Handle refund requests")).title).toBe("Refunds");
    expect(generateContent).toHaveBeenCalledTimes(2);

    generateContent.mockReset().mockRejectedValue(Object.assign(new Error("model not found"), { status: 404 }));
    await service.generateWorkflow("Handle refund requests");
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it("uses the template when no provider is configured", async () => {
    const result = await new AiService().generateWorkflow("Create employee onboarding workflow");
    expect(result.stages.length).toBeGreaterThan(0);
  });
});
