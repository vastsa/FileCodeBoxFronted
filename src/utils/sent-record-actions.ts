import type { SentFileRecord } from '@/types'
import { copyRetrieveCode, copyRetrieveLink, copyWgetCommand } from '@/utils/clipboard'
import { buildSentRecordQrValue } from '@/utils/share-url'

type CopyNotify = (message: string, type: 'success' | 'error') => void
type Translate = (key: string) => string

export function createSentRecordActions(notify: CopyNotify, t: Translate) {
  return {
    copyLink: (record: SentFileRecord) =>
      copyRetrieveLink(record.retrieveCode, {
        notify,
        successMsg: t('fileManage.copyLinkSuccess'),
        errorMsg: t('fileManage.copyFailed')
      }),
    copyCode: (record: SentFileRecord) =>
      copyRetrieveCode(record.retrieveCode, {
        notify,
        successMsg: t('fileManage.copyCodeSuccess'),
        errorMsg: t('fileManage.copyFailed')
      }),
    copyWgetCommand: (record: SentFileRecord) =>
      copyWgetCommand(record.retrieveCode, record.filename, {
        notify,
        successMsg: t('send.messages.wgetCopied'),
        errorMsg: t('fileManage.copyFailed')
      }),
    getQRCodeValue: (record: SentFileRecord) => buildSentRecordQrValue(record)
  }
}
