import { describe, expect, it } from "vitest";
import { countWords } from "../../utils/wordCount";

describe("countWords 下划线", () => {
  it("词内下划线属于正文，不当作斜体标记", () => {
    expect(countWords("snake_case_name")).toBe(15);
  });

  it("词边界的下划线斜体仍会去掉标记", () => {
    expect(countWords("a _b_ c")).toBe(5);
  });

  it("同一行里词内下划线保留，斜体标记去掉", () => {
    expect(countWords("snake_case and _em_")).toBe(17);
  });
});
