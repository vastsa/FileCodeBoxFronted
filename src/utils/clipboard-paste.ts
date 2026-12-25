export const getClipboardFile = (items: DataTransferItemList): File | null => {
  for (let index = 0; index < items.length; index++) {
    const item = items[index]
    if (item.kind !== 'file') {
      continue
    }

    const file = item.getAsFile()
    if (file) {
      return file
    }
  }
  return null
}

export const readClipboardPaste = (event: ClipboardEvent) => {
  const target = event.target as HTMLElement | null
  const data = event.clipboardData
  // 正文也交给浏览器处理，保留原生选区、撤销和 input 事件。
  if (
    !data ||
    event.defaultPrevented ||
    target?.isContentEditable ||
    target?.closest?.('input, textarea, select, [contenteditable], [role="textbox"]')
  )
    return null

  const text = data.getData('text/plain')
  if (text) return { kind: 'text', text } as const
  const file = data.files?.[0] ?? (data.items && getClipboardFile(data.items))
  return file ? ({ kind: 'file', file } as const) : null
}

export type TextInsertionInput = {
  text: string
  insertText: string
  selectionStart: number
  selectionEnd: number
}

export type TextInsertionResult = {
  value: string
  cursor: number
}

export const insertTextAtSelection = ({
  text,
  insertText,
  selectionStart,
  selectionEnd
}: TextInsertionInput): TextInsertionResult => {
  const beforeSelection = text.substring(0, selectionStart)
  const afterSelection = text.substring(selectionEnd)
  return {
    value: beforeSelection + insertText + afterSelection,
    cursor: selectionStart + insertText.length
  }
}
