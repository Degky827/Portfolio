jest.mock("@google/generative-ai", () => ({
  GoogleGenerativeAI: jest.fn(),
}));

describe("Gemini portfolio assistant configuration", () => {
  it("uses the owner-only scope as a true system instruction", async () => {
    jest.resetModules();
    process.env.GEMINI_API_KEY = "AIzaTestKeyForConfiguration";

    const { GoogleGenerativeAI } = require("@google/generative-ai");
    const generateContent = jest.fn(() => Promise.resolve({
      response: { text: () => "Portfolio answer" },
    }));
    const getGenerativeModel = jest.fn(() => ({ generateContent }));
    GoogleGenerativeAI.mockImplementation(() => ({ getGenerativeModel }));

    const { generateGeminiResponse } = require("../gemini.service");
    await expect(generateGeminiResponse("What are Desalegn's skills?")).resolves.toBe("Portfolio answer");

    expect(getGenerativeModel).toHaveBeenCalledWith({
      model: expect.any(String),
      systemInstruction: expect.stringContaining("You ONLY answer questions about Desalegn Kasaye"),
    });
    expect(generateContent).toHaveBeenCalledWith("What are Desalegn's skills?");
  });
});
