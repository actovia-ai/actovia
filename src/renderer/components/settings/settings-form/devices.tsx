import { IS_WEB_CLIENT } from '@actovia/shared/constants/systems'
import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import {
  Alert02Icon,
  AndroidIcon,
  AppleIcon,
  ComputerIcon,
  SmartPhone01Icon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { toast } from '@/components/ui/toast'
import {
  useCancelPairing,
  useDevices,
  useOpenPairing,
  useRenameDevice,
  useResetDevices,
  useRevokeDevice,
  useTestPush,
  useUpdatePushPreferences
} from '@/hooks/use-devices'
import { useFormat } from '@/lib/format'
import type {
  DevicesState,
  PairedDeviceInfo,
  RevokedDeviceInfo
} from '@/services/devices'

import {
  ENTER_UP,
  SettingsEmpty,
  SettingsIntro,
  SettingsItem,
  SettingsNotice
} from '../settings-kit'
import { SettingsRow, SettingsSection } from '../settings-row'
import { DeviceRename } from './device-rename'
import { PairCard, PairingPanel } from './devices-pairing'
import { BrowserDeviceSettings, WebAccessSettings } from './web-access'

function PhoneNotifications({ data }: { data: DevicesState }) {
  const { t } = useTranslation(['settings', 'common'])
  const update = useUpdatePushPreferences()
  const test = useTestPush()
  const prefs = data.push
  if (!prefs) return null
  const phones = data.devices.filter(
    (d) => (d.kind === 'ios' || d.kind === 'android') && d.pushConnected
  )
  const labels = {
    enabled: t('devices.push.enabled'),
    scheduled: t('devices.push.scheduled'),
    chat: t('devices.push.chat'),
    philharmonic: t('devices.push.philharmonic')
  }
  return (
    <SettingsSection title={t('devices.push.title')}>
      {(['enabled', 'scheduled', 'chat', 'philharmonic'] as const).map(
        (key) =>
          (key === 'enabled' || prefs.enabled) && (
            <SettingsRow
              key={key}
              label={labels[key]}
              description={
                key === 'enabled'
                  ? [
                      t('devices.push.privacy'),
                      prefs.enabled &&
                        (phones.length > 0
                          ? t('devices.push.registered')
                          : t('devices.push.waiting'))
                    ]
                      .filter(Boolean)
                      .join(' ')
                  : undefined
              }
            >
              <Switch
                aria-label={labels[key]}
                checked={prefs[key]}
                disabled={update.isPending}
                onCheckedChange={(checked) =>
                  update.mutate({ ...prefs, [key]: checked })
                }
              />
            </SettingsRow>
          )
      )}
      {prefs.enabled &&
        phones.map((device) => (
          <SettingsRow
            key={device.id}
            label={
              phones.length > 1
                ? t('devices.push.test') + ' · ' + device.name
                : t('devices.push.test')
            }
            description={t('devices.push.testHint')}
          >
            <Button
              data-testid={TEST_IDS.devices.testPushButton}
              variant="outline"
              size="sm"
              disabled={update.isPending || test.isPending}
              onClick={() =>
                test.mutate(device.id, {
                  onSuccess: ({ result }) =>
                    toast.add({
                      type: result === 'accepted' ? 'success' : 'error',
                      title: t(`devices.push.result.${result}`)
                    })
                })
              }
            >
              {test.isPending
                ? t('common:state.loading')
                : t('devices.push.send')}
            </Button>
          </SettingsRow>
        ))}
    </SettingsSection>
  )
}

const platformIcons = {
  ios: { icon: AppleIcon, label: 'iOS' },
  android: { icon: AndroidIcon, label: 'Android' },
  web: { icon: ComputerIcon, label: 'Web' }
}

function DeviceRow({
  device,
  onRevoke
}: {
  device: PairedDeviceInfo
  onRevoke: () => void
}) {
  const { t } = useTranslation('settings')
  const format = useFormat()
  const renameDevice = useRenameDevice()
  const platform = device.kind && platformIcons[device.kind]
  const pairedOn = t('devices.row.pairedOn', {
    date: format.dateTime(new Date(device.createdAt), { dateStyle: 'medium' })
  })
  const lastSeen = device.lastSeenAt
    ? t('devices.row.lastSeen', {
        date: format.relativeTime(new Date(device.lastSeenAt))
      })
    : t('devices.row.neverSeen')

  return (
    <SettingsItem
      data-testid={TEST_IDS.devices.deviceRow}
      className={ENTER_UP}
      icon={
        platform ? (
          <span role="img" aria-label={platform.label} title={platform.label}>
            <HugeiconsIcon icon={platform.icon} aria-hidden />
          </span>
        ) : (
          <HugeiconsIcon icon={SmartPhone01Icon} />
        )
      }
      title={<span className="truncate">{device.name}</span>}
      description={
        <p className="truncate text-xs">
          {pairedOn} · {lastSeen}
        </p>
      }
      actions={
        <div className="flex gap-2">
          <DeviceRename
            name={device.name}
            onRename={(name) =>
              renameDevice.mutateAsync({ id: device.id, name })
            }
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid={TEST_IDS.devices.revokeButton}
            onClick={onRevoke}
          >
            {t('devices.row.revoke')}
          </Button>
        </div>
      }
    />
  )
}

/**
 * A device revoked here that has not come back to learn it: it still thinks
 * it is paired until its next request is refused (src/main/lib/lan/revoked.ts).
 */
function RevokedRow({ device }: { device: RevokedDeviceInfo }) {
  const { t } = useTranslation('settings')
  const format = useFormat()
  return (
    <SettingsItem
      className={ENTER_UP}
      icon={<HugeiconsIcon icon={SmartPhone01Icon} />}
      title={
        <span className="text-muted-foreground truncate">
          {device.name ?? t('devices.revoked.unnamed')}
        </span>
      }
      description={
        <p className="truncate text-xs">
          {t('devices.revoked.row', {
            date: format.relativeTime(new Date(device.revokedAt))
          })}
        </p>
      }
    />
  )
}

/**
 * Settings → Integrations → Devices. Nothing on the LAN can use Actovia until a
 * device has been paired from this page: "Pair a device" opens a two-minute
 * window and shows its QR code (see src/main/lib/lan/). The page polls while a
 * window is open — that is how it learns the phone has paired.
 *
 * Top to bottom: the pairing card (an invitation, or the steps + QR code while
 * a window is open), the paired devices, then "Reset all" on its own row, away
 * from the primary action.
 */
export function Devices() {
  return IS_WEB_CLIENT ? <BrowserDeviceSettings /> : <DesktopDevices />
}

function DesktopDevices() {
  const { t } = useTranslation('settings')
  // Confirmations are controlled from here (the house pattern): the dialog's
  // action is a plain button, so closing it is this component's job.
  const [revoking, setRevoking] = useState<PairedDeviceInfo | null>(null)
  const [resetting, setResetting] = useState(false)
  const { data } = useDevices()
  const openPairing = useOpenPairing()
  const cancelPairing = useCancelPairing()
  const revokeDevice = useRevokeDevice()
  const resetDevices = useResetDevices()
  const pairing = data?.pairing ?? null

  // The QR code vanishing is the only other sign a phone has paired, so say
  // so: a device that was not there while a window was open is the new one.
  const lastSeen = useRef<{ ids: Set<string>; pairing: boolean } | null>(null)
  useEffect(() => {
    if (!data) return
    const previous = lastSeen.current
    const added = previous?.pairing
      ? data.devices.find((device) => !previous.ids.has(device.id))
      : undefined
    if (added) {
      toast.add({
        type: 'success',
        title: t('devices.toast.pairedTitle'),
        description: added.name
      })
    }
    lastSeen.current = {
      ids: new Set(data.devices.map((device) => device.id)),
      pairing: data.pairing !== null
    }
  }, [data, t])

  return (
    <>
      <SettingsIntro>{t('devices.description')}</SettingsIntro>

      {data?.certificate === 'unreadable' ? (
        // ISSUE-135: the key was sealed by another safeStorage key; nothing
        // but a new certificate brings the LAN back, so pairing waits on it.
        <div data-testid={TEST_IDS.devices.certificateUnreadable}>
          <SettingsNotice icon={Alert02Icon}>
            <div className="flex flex-col items-start gap-3">
              <span>{t('devices.certificateUnreadable.description')}</span>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                data-testid={TEST_IDS.devices.certificateResetButton}
                onClick={() => setResetting(true)}
              >
                {t('devices.reset.button')}
              </Button>
            </div>
          </SettingsNotice>
        </div>
      ) : pairing ? (
        <PairingPanel
          pairing={pairing}
          onCancel={() => cancelPairing.mutate()}
        />
      ) : (
        <PairCard onPair={() => openPairing.mutate()} />
      )}

      <WebAccessSettings />

      {data && (
        <SettingsSection title={t('devices.heading')}>
          {data.devices.length === 0 ? (
            <SettingsEmpty
              icon={SmartPhone01Icon}
              title={t('devices.empty')}
              description={t('devices.emptyHint')}
            />
          ) : (
            data.devices.map((device) => (
              <DeviceRow
                key={device.id}
                device={device}
                onRevoke={() => setRevoking(device)}
              />
            ))
          )}
        </SettingsSection>
      )}

      {data && <PhoneNotifications data={data} />}

      {data?.revoked && data.revoked.length > 0 && (
        <SettingsSection title={t('devices.revoked.heading')}>
          {data.revoked.map((device) => (
            <RevokedRow
              key={`${device.revokedAt}-${device.name ?? ''}`}
              device={device}
            />
          ))}
        </SettingsSection>
      )}

      <SettingsSection>
        <SettingsRow
          label={t('devices.reset.label')}
          description={t('devices.reset.rowDescription')}
        >
          <Button
            type="button"
            variant="destructive"
            data-testid={TEST_IDS.devices.resetButton}
            onClick={() => setResetting(true)}
          >
            {t('devices.reset.button')}
          </Button>
        </SettingsRow>
      </SettingsSection>

      <AlertDialog
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('devices.revokeDialog.title', { name: revoking?.name ?? '' })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('devices.revokeDialog.description')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('devices.pairing.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const id = revoking?.id
                setRevoking(null)
                if (id) revokeDevice.mutate(id)
              }}
            >
              {t('devices.revokeDialog.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={resetting} onOpenChange={setResetting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('devices.reset.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('devices.reset.description')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('devices.pairing.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setResetting(false)
                resetDevices.mutate()
              }}
            >
              {t('devices.reset.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
