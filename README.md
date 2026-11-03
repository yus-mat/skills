# skills

Agent skills by [@yus-mat](https://github.com/yus-mat).

## design-tally

A counting pass for UI work, not a taste guide.

Most anti-slop skills state principles. Principles get evaded one justification at a time —
each instance looks defensible on its own, and nobody adds them up. This skill makes the
evasion visible by forcing a tally before any design work is presented.

It bans eleven specific patterns, each with a detection rule precise enough to count:
tracked all-caps eyebrows, monospace on prose, 700+ heading weights, italic display type,
border and shadow on one element, a dot leading a pill label, Lucide icons, excess dividers,
excess container cards, excess text, and the same slot repeated across variants that are
presented as distinct.

Ships with a dependency-free Python linter covering six of the rules on CSS, SCSS, HTML,
JSX/TSX and Tailwind:

```
python3 design-tally/scripts/tally.py <path> [--json] [--quiet]
```

Exit code is 1 only when a provable rule has a hit, so it can gate a hook or a CI step.

### Install

```
npx skills add yus-mat/skills@design-tally
```

### Make it yours

The rule list is one person's set of tells. Fork it and edit the tables in `SKILL.md` —
the only requirement is that a new rule states a condition specific enough to count.
Anything you cannot count belongs in a principles skill instead.

## License

MIT
