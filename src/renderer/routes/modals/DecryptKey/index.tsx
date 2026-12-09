import { hasEncryption } from '@cityofzion/blockchain-service'
import type { ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/Button'
import { Input } from '@renderer/components/Input'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { LoggerHelper } from '@renderer/helpers/LoggerHelper'
import { PasswordHelper } from '@renderer/helpers/PasswordHelper'
import { ToastHelper } from '@renderer/helpers/ToastHelper'

import { useActions } from '@renderer/hooks/useActions'
import { useModalState } from '@renderer/hooks/useModalRouter'

import { BottomModalLayout } from '@renderer/layouts/BottomModalLayout'

import { AppError } from '@shared/helpers/ErrorHelper'
import type { TModalState } from '@shared/types/modal'

type TActionsData = {
  password: string
}

export const DecryptKeyModal = () => {
  const { t } = useTranslation('modals', { keyPrefix: 'decryptKey' })
  const { heading, description, encryptedKey, blockchain, onSubmit } = useModalState<TModalState<'decrypt-key'>>()

  const {
    actionData: { password },
    actionState,
    setData,
    handleAct,
  } = useActions<TActionsData>({ password: '' })

  const isDisabled = !password || !actionState.isValid || actionState.isActing

  const handleChangePassword = ({ target }: ChangeEvent<HTMLInputElement>) => {
    setData({ password: target.value })
  }

  const handleSubmit = async () => {
    if (isDisabled) return

    try {
      const service = BlockchainServiceHelper.bsAggregator.blockchainServicesByName[blockchain]

      if (!hasEncryption(service)) {
        ToastHelper.error({ message: t('errors.noEncryptionInterfaceError') })

        return
      }

      const { key } = await service.decrypt(encryptedKey, password)

      await onSubmit(key)
    } catch (error) {
      LoggerHelper.error(error, { where: 'DecryptKeyModal', operation: 'decrypt' })
      ToastHelper.error({ message: AppError.wrap(error, t('decryptKeyError')).message })
    }
  }

  return (
    <BottomModalLayout heading={heading} className="overflow-y-auto">
      <form className="mt-4 flex flex-grow flex-col" onSubmit={handleAct(handleSubmit)}>
        <h2 className="mb-8 text-center">{description}</h2>

        <Input
          name="password"
          id="password"
          label={t('passwordLabel')}
          placeholder={t('passwordPlaceholder')}
          type="password"
          value={password}
          maxLength={PasswordHelper.maximumPasswordLength}
          autoFocus
          clearable
          required
          onChange={handleChangePassword}
        />

        <div className="mt-8 flex flex-grow flex-col justify-end">
          <Button label={t('nextButtonLabel')} type="submit" disabled={isDisabled} loading={actionState.isActing} />
        </div>
      </form>
    </BottomModalLayout>
  )
}

export default DecryptKeyModal
