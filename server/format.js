/**
 * Turns the Markdown that a language model tends to write into WhatsApp's own
 * formatting, where *one star* is bold and there are no headings or named links.
 * Adapted from whatsappFormatter.ts in ekatraone/ekatra-platform-base (MIT,
 * Copyright (c) 2026 Ekatra), which predates this project.
 */
export function toWhatsApp(text) {
  return text
    .replace(/^#{1,6}\s+(.+)$/gm, (_, title) => `*${title.replaceAll('**', '')}*`)
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/__(.+?)__/g, '*$1*')
    .replace(/^[ \t]*[-*][ \t]+/gm, '• ')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
