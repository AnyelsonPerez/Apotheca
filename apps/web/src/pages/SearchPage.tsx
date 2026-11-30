import { useEffect, useState } from 'react'
import { Badge, Button, Card, Group, Loader, Modal, NumberInput, Stack, Text, TextInput, ActionIcon, Tooltip } from '@mantine/core'
import { DateInput } from '@mantine/dates'
import { IconSearch, IconPlus, IconCheck, IconBarcode } from '@tabler/icons-react'
import { notifications } from '@mantine/notifications'
import { useAddMedication, useCimaDetail, useCimaSearch, useCimaBarcodeLookup, useCreateLot } from '../api/hooks'
import { BarcodeScannerModal } from '../components/BarcodeScannerModal'
import type { CimaSearchResult } from '../api/types'

/** Extract the unit count from a CIMA presentation name like "..., 20 sobres" */
function parsePresentationQty(nombre: string): number | null {
  const match = /,\s*(\d+)\s+/i.exec(nombre)
  return match ? Number.parseInt(match[1], 10) : null
}

/** Format a Date as YYYY-MM-DD using local components (avoids toISOString UTC off-by-one). */
function formatLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function SearchPage() {
  const [query, setQuery] = useState('')
  const { data, isFetching } = useCimaSearch(query)
  const addMedication = useAddMedication()

  // Barcode scanner state
  const [scannerOpen, setScannerOpen] = useState(false)
  const barcodeLookup = useCimaBarcodeLookup()

  // Lot modal state — the medication is only saved when the user hits "Guardar"
  const [lotModal, setLotModal] = useState<{ med: CimaSearchResult } | null>(null)
  const [lotForm, setLotForm] = useState({
    quantity: 0,
    daily_dose: '',
    treatment_days: '',
    dose_start_date: null as string | Date | null,
    expiry_date: null as string | Date | null,
  })
  const createLot = useCreateLot()
  const { data: cimaDetail, isFetching: detailLoading } = useCimaDetail(lotModal?.med.nregistro ?? null)

  // Pre-fill quantity from CIMA presentation when detail loads
  useEffect(() => {
    if (cimaDetail?.presentaciones && lotModal) {
      const commercial = cimaDetail.presentaciones.find((p) => p.comerc) ?? cimaDetail.presentaciones[0]
      if (commercial) {
        const qty = parsePresentationQty(commercial.nombre)
        if (qty != null) {
          setLotForm((prev) => ({ ...prev, quantity: qty }))
        }
      }
    }
  }, [cimaDetail, lotModal])

  // Handle barcode scan result — a one-shot mutation per scan keeps the
  // scanner in control of its own feedback state (mobile parity). Returns
  // false on failure so the scanner restarts its camera instead of dying.
  const handleScan = async (barcode: string): Promise<boolean> => {
    try {
      const result = await barcodeLookup.mutateAsync(barcode)
      setLotForm({ quantity: 0, daily_dose: '', treatment_days: '', dose_start_date: null, expiry_date: null })
      setLotModal({
        med: {
          nregistro: result.nregistro,
          nombre: result.nombre,
          pactivos: result.pactivos,
          labtitular: result.labtitular,
          dosis: result.dosis,
          cpresc: result.cpresc,
          in_inventory: result.in_inventory,
          medication_id: result.medication_id ?? undefined,
        },
      })
      setScannerOpen(false)
      return true
    } catch (err) {
      const message = err instanceof Error && err.message ? err.message : 'CN no encontrado'
      notifications.show({
        message: `No se encontró el medicamento en CIMA: ${message}`,
        color: 'red',
      })
      return false
    }
  }

  const handleAdd = (r: CimaSearchResult) => {
    setLotForm({ quantity: 0, daily_dose: '', treatment_days: '', dose_start_date: null, expiry_date: null })
    setLotModal({ med: r })
  }

  const handleCreateLot = async () => {
    if (!lotModal) return
    try {
      const med = await addMedication.mutateAsync(lotModal.med.nregistro)
      await createLot.mutateAsync({
        medication_id: med.id,
        quantity: lotForm.quantity,
        daily_dose: lotForm.daily_dose ? Number(lotForm.daily_dose) : null,
        treatment_days: lotForm.treatment_days ? Number(lotForm.treatment_days) : null,
        dose_start_date: lotForm.dose_start_date ? formatLocalDate(new Date(lotForm.dose_start_date)) : null,
        expiry_date: lotForm.expiry_date ? formatLocalDate(new Date(lotForm.expiry_date)) : null,
      })
      notifications.show({ message: 'Lote guardado', color: 'green' })
      setLotModal(null)
    } catch (err) {
      notifications.show({ message: String(err instanceof Error ? err.message : err), color: 'red' })
    }
  }

  const inventoryResults = data?.inventory ?? []
  const cimaResults = data?.cima ?? []

  const renderResult = (r: CimaSearchResult, fromInventory: boolean) => {
    const alreadyInInventory = fromInventory || r.in_inventory
    return (
      <Card key={`${r.nregistro}-${fromInventory}`} withBorder padding="sm">
        <Group justify="space-between" align="flex-start">
          <div style={{ flex: 1 }}>
            <Group gap="xs" align="center">
              <Text fw={500} size="sm">{r.nombre}</Text>
              {alreadyInInventory && (
                <Badge size="xs" variant="light" color="teal" leftSection={<IconCheck size={10} />}>
                  En inventario
                </Badge>
              )}
              {(r.receta || (r.cpresc && r.cpresc !== 'Sin Receta')) && (
                <Badge size="xs" variant="light" color="red">{r.receta ? 'Con receta' : r.cpresc}</Badge>
              )}
            </Group>
            {r.pactivos && <Text size="xs" c="dimmed">{r.pactivos}</Text>}
            <Group mt={4} gap="xs">
              <Badge size="xs" variant="light">{r.nregistro}</Badge>
              {r.labtitular && <Badge size="xs" variant="light" color="gray">{r.labtitular}</Badge>}
              {r.dosis && <Badge size="xs" variant="light" color="blue">{r.dosis}</Badge>}
            </Group>
          </div>
          <Button
            size="xs"
            variant={alreadyInInventory ? 'light' : 'filled'}
            color="teal"
            leftSection={<IconPlus size={14} />}
            loading={addMedication.isPending}
            onClick={() => handleAdd(r)}
          >
            {alreadyInInventory ? 'Añadir lote' : 'Añadir'}
          </Button>
        </Group>
      </Card>
    )
  }

  return (
    <Stack>
      <Text fw={700} size="xl">Buscar medicamento</Text>
      <Group gap="xs" align="flex-end">
        <TextInput
          placeholder="Busca por nombre o principio activo…"
          leftSection={<IconSearch size={16} />}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ flex: 1 }}
        />
        <Tooltip label="Escanear código de barras">
          <ActionIcon
            variant="light"
            color="teal"
            size="lg"
            onClick={() => setScannerOpen(true)}
            aria-label="Escanear código de barras"
          >
            <IconBarcode size={20} />
          </ActionIcon>
        </Tooltip>
      </Group>
      <BarcodeScannerModal
        opened={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleScan}
      />
      <Stack gap="xs">
        {isFetching && <Text c="dimmed">Buscando…</Text>}

        {!isFetching && query.length >= 2 && inventoryResults.length === 0 && cimaResults.length === 0 && (
          <Text c="dimmed">Sin resultados</Text>
        )}

        {inventoryResults.length > 0 && (
          <>
            <Text size="sm" fw={600} c="teal.7" mt="xs">En tu inventario</Text>
            {inventoryResults.map((r) => renderResult(r, true))}
          </>
        )}

        {cimaResults.length > 0 && (
          <>
            <Text size="sm" fw={600} c="dimmed" mt="xs">Resultados de CIMA ({data?.total_cima ?? cimaResults.length} total)</Text>
            {cimaResults.map((r) => renderResult(r, false))}
          </>
        )}
      </Stack>

      <Modal
        opened={!!lotModal}
        onClose={() => setLotModal(null)}
        title={
          <Group gap="xs">
            <IconPlus size={18} color="#0CA678" />
            <Text fw={600}>Añadir lote</Text>
          </Group>
        }
      >
        <Stack>
          <Text size="sm" c="dimmed">{lotModal?.med.nombre}</Text>
          {lotModal?.med.in_inventory && (
            <Badge variant="light" color="teal" w="fit-content" leftSection={<IconCheck size={10} />}>
              En inventario
            </Badge>
          )}
          {lotModal?.med.dosis && (
            <Badge variant="light" color="blue" w="fit-content">{lotModal.med.dosis}</Badge>
          )}
          <NumberInput
            label="Cantidad"
            min={0}
            value={lotForm.quantity}
            onChange={(v) => setLotForm({ ...lotForm, quantity: Number(v) || 0 })}
            rightSection={detailLoading ? <Loader size="xs" /> : null}
            rightSectionWidth={28}
          />
          {detailLoading && (
            <Text size="xs" c="dimmed">Consultando presentaciones de CIMA…</Text>
          )}
          <DateInput
            label="Fecha de caducidad"
            placeholder="Selecciona la fecha"
            valueFormat="DD/MM/YYYY"
            value={lotForm.expiry_date}
            onChange={(v) => setLotForm({ ...lotForm, expiry_date: v })}
            clearable
          />
          <TextInput
            label="Dosis diaria"
            placeholder="2.5"
            value={lotForm.daily_dose}
            onChange={(e) => setLotForm({ ...lotForm, daily_dose: e.target.value })}
          />
          <TextInput
            label="Duración del tratamiento (días)"
            placeholder="5"
            value={lotForm.treatment_days}
            onChange={(e) => setLotForm({ ...lotForm, treatment_days: e.target.value })}
          />
          <DateInput
            label="Fecha de inicio de la toma"
            placeholder="Cuándo empezaste a tomarlo"
            valueFormat="DD/MM/YYYY"
            value={lotForm.dose_start_date}
            onChange={(v) => setLotForm({ ...lotForm, dose_start_date: v })}
            clearable
          />
          <Button color="teal" loading={addMedication.isPending || createLot.isPending} onClick={handleCreateLot}>
            Guardar
          </Button>
        </Stack>
      </Modal>
    </Stack>
  )
}
