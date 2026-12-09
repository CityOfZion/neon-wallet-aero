import { Fragment } from 'react'

import type { TBSServiceName } from '@cityofzion/bs-multichain'
import type { ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Banner } from '@renderer/components/Banner'
import { BlockchainSelect } from '@renderer/components/BlockchainSelect'
import { Button } from '@renderer/components/Button'
import { Input } from '@renderer/components/Input'
import { Separator } from '@renderer/components/Separator'

import { StringHelper } from '@renderer/helpers/StringHelper'

import { useActions } from '@renderer/hooks/useActions'
import { useModalNavigate, useModalState } from '@renderer/hooks/useModalRouter'
import { useNameService } from '@renderer/hooks/useNameService'

import { BottomModalLayout } from '@renderer/layouts/BottomModalLayout'

import type { TModalState } from '@shared/types/modal'

type TActionsData = {
  address: string
  blockchain?: TBSServiceName
}

export const ContactAddressFormModal = () => {
  const { t } = useTranslation('modals', { keyPrefix: 'contactAddressForm' })
  const { name, initialAddress, onSaveAddress } = useModalState<TModalState<'contact-address-form'>>()
  const { modalNavigate } = useModalNavigate()
  const { t: tCommon } = useTranslation('common', { keyPrefix: 'general' })
  const { modalNavigateWrapper } = useModalNavigate()

  const {
    isNameService,
    isValidAddressOrDomainAddress,
    isValidatingAddressOrDomainAddress,
    validateAddressOrNS,
    validatedAddress,
  } = useNameService()

  const { actionData, setData, handleAct } = useActions<TActionsData>({
    address: initialAddress?.address || '',
    blockchain: initialAddress?.blockchain,
  })

  const isEditing = !!initialAddress

  const handleChange = ({ target: { value } }: ChangeEvent<HTMLInputElement>) => {
    const fixedValue = StringHelper.removeSpecialCharacters(value, { allowSpaces: false, allowDots: true })
    setData({ address: fixedValue })
    validateAddressOrNS(fixedValue, actionData.blockchain)
  }

  const handleSelectBlockchain = (blockchain: TBSServiceName) => {
    setData({ blockchain })

    const { address } = actionData

    if (address) validateAddressOrNS(address, blockchain)
  }

  const handleSubmit = ({ blockchain, address }: TActionsData) => {
    if (!blockchain || !address) return

    onSaveAddress({ blockchain, address })

    modalNavigate(-1)
  }

  return (
    <BottomModalLayout heading={isEditing ? t('editAddress') : t('addAddress')}>
      <form className="flex h-full flex-col justify-between" onSubmit={handleAct(handleSubmit)}>
        <div className="flex flex-col gap-y-6 text-sm">
          <div>
            <p className="pb-2 text-xs font-bold text-gray-100 uppercase">{t('name')}</p>
            <p className="text-base">{StringHelper.truncateMiddle(name, 35)}</p>
          </div>
          <Separator />

          <div className="flex flex-col gap-y-2">
            <p className="text-xs font-bold text-gray-100 uppercase">{t('blockchain')}</p>

            <BlockchainSelect value={actionData.blockchain} onSelect={handleSelectBlockchain} />
          </div>

          <Input
            name="address"
            id="address"
            label={t('addressOrDomain')}
            value={actionData.address}
            maxLength={200}
            onChange={handleChange}
            clearable
            pastable
            loading={isValidatingAddressOrDomainAddress}
            disabled={!actionData.blockchain}
            error={isValidAddressOrDomainAddress === false}
            contentClassName="bg-asphalt"
          />

          {isNameService && <p className="text-blue">{validatedAddress}</p>}

          {isValidAddressOrDomainAddress !== undefined && (
            <Fragment>
              {!isValidAddressOrDomainAddress ? (
                <Banner message={t('messages.invalidAddress')} type="error" />
              ) : (
                <Banner
                  message={isNameService ? t('messages.nnsComplete') : t('messages.addressComplete')}
                  type="success"
                />
              )}
            </Fragment>
          )}
        </div>

        <div className="flex gap-x-3 pt-4">
          <Button
            className="w-30"
            onClick={modalNavigateWrapper(-1)}
            label={tCommon('cancel')}
            variant="card"
            colorSchema="gray"
          />

          <Button
            label={isEditing ? t('updateAddressButtonLabel') : t('saveAddressButtonLabel')}
            variant="card"
            className="w-full"
            type="submit"
            disabled={!isValidAddressOrDomainAddress || isValidatingAddressOrDomainAddress}
          />
        </div>
      </form>
    </BottomModalLayout>
  )
}

export default ContactAddressFormModal
