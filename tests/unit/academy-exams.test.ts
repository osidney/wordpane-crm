import { test, expect } from "vitest";
import { grade } from "@/server/academy/exams";

test("requires all answers and applies exact minimum before approval", () => {
  const question = { text: "Escolha A", options: ["A", "B"], correct: 0 };
  const exam = {
    limit: 1,
    minimum: 67,
    questions: [question, question, question],
  };
  expect(grade(exam, [0, 0])).toBeNull();
  expect(grade(exam, [0, 1, 2])).toBeNull();
  expect(grade(exam, [0, 0, 1])).toEqual({ passed: false, score: 66 });
  expect(grade(exam, [0, 0, 0])).toEqual({ passed: true, score: 100 });
});
