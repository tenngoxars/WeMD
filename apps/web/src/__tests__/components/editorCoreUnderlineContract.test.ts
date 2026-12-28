// 下划线在编辑器（lezer）和 core（markdown-it）里各有一套实现，
// 这里用同一组 fixture 断言两侧识别出的下划线完全相同。
import { describe, expect, it } from "vitest";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { createMarkdownParser } from "@wemd/core";
import { underlineExtension } from "../../components/Editor/markdownUnderline";

const editorUnderlines = (doc: string): string[] => {
  const state = EditorState.create({
    doc,
    extensions: [
      markdown({ base: markdownLanguage, extensions: [underlineExtension] }),
    ],
  });
  const tree = ensureSyntaxTree(state, state.doc.length, 10000)!;
  const result: string[] = [];
  tree.iterate({
    enter: (node) => {
      if (node.name !== "Underline") return;
      result.push(state.doc.sliceString(node.from + 2, node.to - 2));
    },
  });
  return result;
};

const coreUnderlines = (doc: string): string[] =>
  Array.from(
    createMarkdownParser()
      .render(doc)
      .matchAll(/<u>(.*?)<\/u>/g),
    (match) => match[1],
  );

const cases: { name: string; doc: string; expected: string[] }[] = [
  { name: "C++ 出现两次", doc: "从 C++11 到 C++20 的变化", expected: [] },
  { name: "C++ 紧跟中文", doc: "学习C++和现代c++的区别", expected: [] },
  {
    name: "编译器和标准库名称",
    doc: "g++、clang++、MSVC++、libc++、libstdc++、Notepad++、DevC++。",
    expected: [],
  },
  { name: "自增运算符", doc: "i++和++i的区别", expected: [] },
  {
    name: "C++ 之后的下划线",
    doc: "C++是一门语言，++重点++在这里",
    expected: ["重点"],
  },
  {
    name: "英文单词后的下划线",
    doc: "使用WeMD++编辑器++，共100++元++",
    expected: ["编辑器", "元"],
  },
  { name: "单词内部的下划线", doc: "He++llo++", expected: ["llo"] },
  { name: "中文后的下划线", doc: "这是++重点++内容", expected: ["重点"] },
];

describe("编辑器与 core 的下划线识别契约", () => {
  it.each(cases)("$name", ({ doc, expected }) => {
    expect(coreUnderlines(doc)).toEqual(expected);
    expect(editorUnderlines(doc)).toEqual(expected);
  });
});
