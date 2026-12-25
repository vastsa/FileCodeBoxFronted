import type { ReceivedFileRecord } from '@/types'

export function getMediaPreviewType(record: ReceivedFileRecord | null) {
  // A media element fetches the download URL. Only -1 explicitly means unlimited;
  // older history entries without quota information must remain download-only.
  if (
    record?.type !== 'file' ||
    !record.downloadUrl ||
    record.expiredCount !== -1 ||
    record.remainingDownloads != null
  )
    return null

  const extension = record.filename.match(/\.([^.]+)$/)?.[1].toLowerCase() ?? ''
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'].includes(extension)) return 'image'
  if (['mp4', 'webm', 'ogg', 'mov', 'm4v'].includes(extension)) return 'video'
  if (['mp3', 'wav', 'm4a', 'flac'].includes(extension)) return 'audio'
  return null
}

const MARKDOWN_ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'em',
  'u',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'blockquote',
  'code',
  'pre',
  'a'
]

const MARKDOWN_ALLOWED_ATTR = ['href', 'title', 'class']

type MarkedRenderer = (typeof import('marked'))['marked']
type DOMPurifyModule = (typeof import('dompurify'))['default']

let markdownRendererLoader: Promise<{
  marked: MarkedRenderer
  DOMPurify: DOMPurifyModule
}> | null = null

const loadMarkdownRenderer = async () => {
  markdownRendererLoader ??= Promise.all([import('marked'), import('dompurify')]).then(
    ([markedModule, domPurifyModule]) => ({
      marked: markedModule.marked,
      DOMPurify: domPurifyModule.default
    })
  )
  return markdownRendererLoader
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export async function renderMarkdownPreview(content: string): Promise<string> {
  try {
    const { marked, DOMPurify } = await loadMarkdownRenderer()
    // Block resource tags before even the sanitizer parses the HTML.
    const renderer = new marked.Renderer()
    renderer.image = ({ text }) => escapeHtml(text)
    renderer.html = ({ text }) => escapeHtml(text)
    const rawHtml = await marked(content, { renderer })
    return DOMPurify.sanitize(rawHtml, {
      ALLOWED_TAGS: MARKDOWN_ALLOWED_TAGS,
      ALLOWED_ATTR: MARKDOWN_ALLOWED_ATTR,
      ALLOWED_URI_REGEXP:
        /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|cid|xmpp|xxx):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i
    })
  } catch (error) {
    console.error('Markdown 渲染失败:', error)
    // The result is consumed by v-html, even when parsing or loading dependencies fails.
    // Escape without DOMPurify so a failed renderer can never expose raw HTML.
    return escapeHtml(content)
  }
}
