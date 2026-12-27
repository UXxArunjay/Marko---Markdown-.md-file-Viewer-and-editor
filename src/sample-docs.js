/**
 * Starter documents offered under "New document".
 */
const today = () => new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

export const SAMPLE_DOCS = {
  blank: {
    name: 'Untitled.md',
    get content() {
      return '# Untitled\n\n';
    }
  },

  meetingNotes: {
    name: 'Meeting notes.md',
    get content() {
      return `# Meeting notes

**Date:** ${today()}
**People:**

## Agenda

1. 
2. 
3. 

## Notes



## Decisions

- 

## Follow-ups

- [ ] Who does what, by when
- [ ] 
`;
    }
  },

  techDoc: {
    name: 'Technical spec.md',
    get content() {
      return `# Technical spec: feature name

**Author:**
**Status:** Draft
**Last updated:** ${today()}

## Problem

What is broken or missing today, and who is affected?

## Goals

- 

## Non-goals

- 

## Design

How it works. Keep it short; link to details.

\`\`\`mermaid
flowchart LR
    User --> App
    App --> Store[(Storage)]
\`\`\`

## Alternatives considered

| Option | Why not |
| --- | --- |
|  |  |

## Rollout

- [ ] Build behind a flag
- [ ] Test with a small group
- [ ] Turn on for everyone

## Open questions

- 
`;
    }
  },

  welcome: {
    name: 'Markdown cheat sheet.md',
    content: `# Markdown cheat sheet

Everything below is plain text. Switch to **Edit** to see how each part is written.

## Text

Write **bold**, *italic*, ~~struck through~~ and \`inline code\`.
Make a [link](https://commonmark.org/help/) by putting the text in square brackets and the address in round ones.

> A quote starts with a greater-than sign.

## Lists

- Bullets start with a dash
- Indent with two spaces to nest
  - like this

1. Numbered lists
2. count themselves

- [x] Checklists use brackets
- [ ] Click a box while reading to tick it

## Headings

Start a line with \`#\` for a title, \`##\` for a section and \`###\` for a sub-section. They appear under Contents in the side panel.

## Tables

| Fruit | Colour | Price |
| --- | --- | ---: |
| Mango | Yellow | 60 |
| Jamun | Purple | 40 |

## Code

\`\`\`python
def greet(name):
    return f"Hello, {name}"
\`\`\`

## Callouts

> [!NOTE]
> Useful information the reader should notice.

> [!WARNING]
> Something that needs care.

Other kinds: \`[!TIP]\`, \`[!IMPORTANT]\`, \`[!CAUTION]\`.

## Maths

Inline: $E = mc^2$. On its own line:

$$
\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}
$$

A plain price like $5 stays as text.

## Diagrams

\`\`\`mermaid
flowchart LR
    Idea --> Draft --> Review --> Publish
\`\`\`

## Divider

Three dashes on their own line:

---

That's all you need.
`
  }
};
