import { useCallback } from 'react'

import { BSKeychainHelper, hasWalletConnect } from '@cityofzion/blockchain-service'
import { WalletKitHelper } from '@cityofzion/bs-multichain'
import cloneDeep from 'lodash/cloneDeep'
import { useTranslation } from 'react-i18next'

import { AccountHelper } from '@renderer/helpers/AccountHelper'
import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { ContactsHelper } from '@renderer/helpers/ContactsHelper'
import { HardwareWalletHelper } from '@renderer/helpers/HardwareWalletHelper'
import { ToastHelper } from '@renderer/helpers/ToastHelper'
import { UtilsHelper } from '@renderer/helpers/UtilsHelper'

import { authReducerActions } from '@renderer/store/reducers/auth'
import { contactReducerActions } from '@renderer/store/reducers/contact'
import { utilityReducerActions } from '@renderer/store/reducers/utility'
import { EncryptionHelper } from '@shared/helpers/EncryptionHelper'
import { AppError } from '@shared/helpers/ErrorHelper'
import { rendererApi } from '@shared/message-api/renderer'
import type {
  TAccountToCreate,
  TAccountToEdit,
  TAccountToImport,
  TImportAccountsParam,
  TWalletToCreate,
  TWalletToEdit,
} from '@shared/types/blockchain'
import type { TAccount, TContact, TWallet } from '@shared/types/store'

import { useAccountsSelector } from './useAccountSelector'
import { useLoginSessionSelector } from './useAuthSelector'
import { useAppDispatch } from './useRedux'
import { useWalletsSelector } from './useWalletSelector'

export function useBlockchainActions() {
  const dispatch = useAppDispatch()
  const { loginSessionRef } = useLoginSessionSelector()
  const { t: tCommon } = useTranslation('common')
  const { t: tHook } = useTranslation('hooks', { keyPrefix: 'useBlockchainActions' })
  const { wallets, walletsRef } = useWalletsSelector()
  const { accounts } = useAccountsSelector()

  const saveContacts = async (contacts: TContact[]) => {
    if (!loginSessionRef.current?.encryptedPassword) return

    const encryptedContacts = await ContactsHelper.encryptContacts(contacts, loginSessionRef.current.encryptedPassword)

    for (const encryptedContact of encryptedContacts) {
      dispatch(contactReducerActions.saveContact(encryptedContact))
    }
  }

  const createWallet = useCallback(
    async ({ name, mnemonic, id, backupStatus, type = 'standard' }: TWalletToCreate) => {
      if (!loginSessionRef.current) {
        throw new AppError(tCommon('errors.noLoginSession'))
      }

      let encryptedMnemonic: string | undefined

      if (mnemonic) {
        encryptedMnemonic = await EncryptionHelper.encrypt(
          BSKeychainHelper.normalizeMnemonic(mnemonic),
          loginSessionRef.current.encryptedPassword
        )
      }

      const newWallet: TWallet = {
        name,
        id: id || UtilsHelper.uuid(),
        encryptedMnemonic,
        type,
        accounts: [],
        backupStatus: backupStatus || 'unsuccessful',
      }

      dispatch(authReducerActions.saveWallet(newWallet))

      return newWallet
    },
    [dispatch, loginSessionRef, tCommon]
  )

  // Returns the standard wallet that was created or imported with the given mnemonic, if there is one
  const findWalletByMnemonic = useCallback(
    async (mnemonic: string): Promise<TWallet | undefined> => {
      if (!loginSessionRef.current) return undefined

      const normalizedMnemonic = BSKeychainHelper.normalizeMnemonic(mnemonic)

      for (const wallet of walletsRef.current) {
        if (wallet.type !== 'standard' || !wallet.encryptedMnemonic) continue

        const walletMnemonic = await EncryptionHelper.decrypt(
          wallet.encryptedMnemonic,
          loginSessionRef.current.encryptedPassword
        )

        if (BSKeychainHelper.normalizeMnemonic(walletMnemonic) === normalizedMnemonic) return wallet
      }

      return undefined
    },
    [loginSessionRef, walletsRef]
  )

  const createStandardAccount = useCallback(
    async ({ blockchain, name, wallet, id }: TAccountToCreate) => {
      if (!loginSessionRef.current) {
        throw new AppError(tCommon('errors.noLoginSession'))
      }

      if (!wallet.encryptedMnemonic) {
        throw new AppError(tCommon('errors.noMnemonic'))
      }

      const mnemonic = await EncryptionHelper.decrypt(
        wallet.encryptedMnemonic,
        loginSessionRef.current.encryptedPassword
      )

      const accountOrder = AccountHelper.getNextOrderOrMissing(wallet.accounts, blockchain)
      const service = BlockchainServiceHelper.bsAggregator.blockchainServicesByName[blockchain]
      const generatedAccount = await service.generateAccountFromMnemonic(mnemonic, accountOrder)

      const encryptedKey = await EncryptionHelper.encrypt(
        generatedAccount.key,
        loginSessionRef.current.encryptedPassword
      )

      const newAccount: TAccount = {
        id: id || UtilsHelper.uuid(),
        idWallet: wallet.id,
        name,
        blockchain,
        address: generatedAccount.address,
        type: 'standard',
        encryptedKey,
        order: accountOrder,
      }

      dispatch(authReducerActions.saveAccount(newAccount))

      const firstAccount = await service.generateAccountFromMnemonic(mnemonic, 0)
      dispatch(
        utilityReducerActions.saveLastIndexByWallet({
          firstAccountAddress: firstAccount.address,
          index: accountOrder,
          blockchain,
        })
      )

      return newAccount
    },
    [loginSessionRef, tCommon, dispatch]
  )

  const importAccount = useCallback(
    async ({ address, blockchain, type, wallet, key, name, order }: TAccountToImport) => {
      let encryptedKey: string | undefined

      if (!loginSessionRef.current) {
        throw new AppError(tCommon('errors.noLoginSession'))
      }

      if (type === 'standard' || type === 'hardware') {
        if (!key) {
          throw new AppError(tCommon('errors.noKey'))
        }

        encryptedKey = await EncryptionHelper.encrypt(key, loginSessionRef.current.encryptedPassword)
      }

      const accountOrder = order ?? AccountHelper.getNextOrderOrMissing(wallet.accounts, blockchain)

      const newAccount: TAccount = {
        id: UtilsHelper.uuid(),
        idWallet: wallet.id,
        name: name || tCommon('account.defaultName', { accountNumber: accountOrder + 1 }),
        blockchain,
        address,
        type,
        encryptedKey,
        order: accountOrder,
      }

      dispatch(authReducerActions.saveAccount(newAccount))

      return newAccount
    },
    [loginSessionRef, tCommon, dispatch]
  )

  const importAccounts = useCallback(
    async ({ accounts: accountsToImport, wallet }: TImportAccountsParam) => {
      if (!loginSessionRef.current) {
        throw new AppError(tCommon('errors.noLoginSession'))
      }

      const clonedWallet = cloneDeep(wallet)

      for (const accountToImport of accountsToImport) {
        const account = await importAccount({ ...accountToImport, wallet: clonedWallet })

        clonedWallet.accounts = [...clonedWallet.accounts, account]
      }

      return clonedWallet.accounts
    },
    [loginSessionRef, tCommon, importAccount]
  )

  const deleteAccount = useCallback(
    async (account: TAccount) => {
      const filteredAccounts = accounts.filter(({ idWallet }) => idWallet === account.idWallet)

      if (filteredAccounts.length === 1) {
        ToastHelper.error({ message: tHook('errors.deleteLastAccountError') })
        return
      }

      const service = BlockchainServiceHelper.bsAggregator.blockchainServicesByName[account.blockchain]

      if (hasWalletConnect(service)) {
        const sessions = await rendererApi.send('wallet-connect:get-sessions')

        const accountSessions = WalletKitHelper.filterSessions(Object.values(sessions), {
          addresses: [account.address],
          chains: [service.walletConnectService.chain],
        })

        await Promise.allSettled(
          accountSessions.map(session =>
            rendererApi.send('wallet-connect:disconnect', {
              topic: session.topic,
              reason: WalletKitHelper.getError('USER_DISCONNECTED'),
            })
          )
        )
      }

      dispatch(authReducerActions.deleteAccount(account))
    },
    [dispatch, tHook, accounts]
  )

  const deleteWallet = useCallback(
    async (wallet: TWallet) => {
      const isLastWallet = wallets.length === 1

      if (isLastWallet) {
        ToastHelper.error({ message: tHook('errors.deleteLastWalletError') })
        return
      }

      const sessions = await rendererApi.send('wallet-connect:get-sessions')

      const addresses: string[] = []
      const chains: string[] = []

      for (const account of wallet.accounts) {
        const service = BlockchainServiceHelper.bsAggregator.blockchainServicesByName[account.blockchain]
        if (!hasWalletConnect(service)) continue

        addresses.push(account.address)
        chains.push(service.walletConnectService.chain)
      }

      const accountSessions = WalletKitHelper.filterSessions(Object.values(sessions), { addresses, chains })
      await Promise.allSettled(
        accountSessions.map(session =>
          rendererApi.send('wallet-connect:disconnect', {
            topic: session.topic,
            reason: WalletKitHelper.getError('USER_DISCONNECTED'),
          })
        )
      )

      const isHardwareWalletConnected =
        wallet.type === 'hardware' && wallet.accounts.some(account => account.type === 'hardware')

      if (isHardwareWalletConnected) {
        await HardwareWalletHelper.disconnect()
      }

      dispatch(authReducerActions.deleteWallet(wallet.id))
    },

    [dispatch, tHook, wallets]
  )

  const editAccount = useCallback(
    async ({ account, data }: TAccountToEdit) => {
      if (!loginSessionRef.current) {
        throw new AppError(tCommon('errors.noLoginSession'))
      }

      let encryptedKey = account.encryptedKey

      if (data.key) {
        encryptedKey = await EncryptionHelper.encrypt(data.key, loginSessionRef.current.encryptedPassword)
        delete data.key
      }

      const editedAccount: TAccount = { ...account, ...data, encryptedKey }

      dispatch(authReducerActions.saveAccount(editedAccount))

      return editedAccount
    },
    [dispatch, loginSessionRef, tCommon]
  )

  const editWallet = useCallback(
    async ({ data, wallet }: TWalletToEdit) => {
      if (!loginSessionRef.current) {
        throw new AppError(tCommon('errors.noLoginSession'))
      }

      let encryptedMnemonic = wallet.encryptedMnemonic

      if (data.mnemonic) {
        encryptedMnemonic = await EncryptionHelper.encrypt(
          BSKeychainHelper.normalizeMnemonic(data.mnemonic),
          loginSessionRef.current.encryptedPassword
        )

        delete data.mnemonic
      }

      const editedWallet: TWallet = { ...wallet, ...data, encryptedMnemonic }

      dispatch(authReducerActions.saveWallet(editedWallet))

      return editedWallet
    },
    [dispatch, loginSessionRef, tCommon]
  )

  return {
    saveContacts,
    createWallet,
    findWalletByMnemonic,
    createStandardAccount,
    importAccount,
    importAccounts,
    deleteWallet,
    deleteAccount,
    editAccount,
    editWallet,
  }
}
