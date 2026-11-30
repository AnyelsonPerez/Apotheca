import { http, HttpResponse } from 'msw'

const API_URL = '/api'

/** Shared inventory/lot fixtures used across page + hook tests. */
export const mockInventory = [
  {
    id: 'med-1',
    national_code: '123456',
    name: 'Ibuprofeno 400mg',
    laboratory: 'Lab A',
    dosage: '400mg',
    active_ingredient_name: 'Ibuprofeno',
    presentation_name: 'comprimidos',
    total_quantity: 20,
    lots: [
      {
        id: 'lot-1',
        medication_id: 'med-1',
        user_id: 'u1',
        quantity: 20,
        expiry_date: '2027-12-31',
        daily_dose: 2,
        treatment_days: 10,
        dose_start_date: '2025-01-01',
        effective_quantity: 18,
        acquired_at: '2025-01-01',
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
      },
    ],
  },
  {
    id: 'med-2',
    national_code: '654321',
    name: 'Paracetamol 500mg',
    laboratory: 'Lab B',
    dosage: '500mg',
    active_ingredient_name: 'Paracetamol',
    presentation_name: 'comprimidos',
    total_quantity: 0,
    lots: [],
  },
]

export const mockMedications = mockInventory.map((m) => ({
  id: m.id,
  national_code: m.national_code,
  name: m.name,
  barcode: null,
  laboratory: m.laboratory,
  dosage: m.dosage,
  prescription: false,
  cpresc: 'Sin Receta',
  active_ingredient_name: m.active_ingredient_name,
  presentation_name: m.presentation_name,
  lots: m.lots,
}))

export const mockSettings = [
  { key: 'expiry_warning_days', value: '30' },
  { key: 'depletion_threshold_days', value: '7' },
  { key: 'ntfy_topic', value: 'apotheca' },
  { key: 'ntfy_url', value: 'https://ntfy.sh' },
]

export const mockCimaSearch = {
  inventory: [
    {
      nregistro: '123456',
      nombre: 'Ibuprofeno 400mg',
      pactivos: 'IBUPROFENO',
      labtitular: 'Lab A',
      dosis: '400 mg',
      cpresc: 'Sin Receta',
      receta: false,
      in_inventory: true,
      medication_id: 'med-1',
    },
  ],
  cima: [
    {
      nregistro: '789012',
      nombre: 'Amoxicilina 500mg',
      pactivos: 'AMOXICILINA',
      labtitular: 'Lab C',
      dosis: '500 mg',
      cpresc: 'Con Receta',
      receta: true,
      in_inventory: false,
      medication_id: undefined,
    },
  ],
  total_cima: 1,
  page: 1,
  page_size: 20,
}

export const mockCimaDetail = {
  nregistro: '789012',
  nombre: 'Amoxicilina 500mg',
  dosis: '500 mg',
  presentaciones: [{ cn: '1', nombre: 'Caja, 30 sobres', comerc: true }],
  principiosActivos: [{ nombre: 'AMOXICILINA', cantidad: '500', unidad: 'mg' }],
}

export const mockCimaBarcode = {
  nregistro: '789012',
  nombre: 'Amoxicilina 500mg',
  pactivos: 'AMOXICILINA',
  labtitular: 'Lab C',
  cpresc: 'Con Receta',
  receta: true,
  comerc: true,
  dosis: '500 mg',
  in_inventory: false,
  medication_id: null,
  total_quantity: 0,
}

export const handlers = [
  http.post(`${API_URL}/auth/login`, async ({ request }) => {
    const body = await request.json() as { email: string; password: string }
    if (body.email === 'test@example.com' && body.password === 'testpassword123') {
      return HttpResponse.json({
        access_token: 'mock-access-token',
        refresh_token: 'mock-refresh-token',
        token_type: 'bearer',
      })
    }
    return HttpResponse.json({ detail: 'Email o contraseña incorrectos' }, { status: 401 })
  }),

  http.post(`${API_URL}/auth/register`, async ({ request }) => {
    const body = await request.json() as { email: string }
    if (body.email === 'existing@example.com') {
      return HttpResponse.json({ detail: 'Email already registered' }, { status: 409 })
    }
    return HttpResponse.json({
      access_token: 'mock-access-token',
      refresh_token: 'mock-refresh-token',
      token_type: 'bearer',
    }, { status: 201 })
  }),

  http.post(`${API_URL}/auth/refresh`, () => {
    return HttpResponse.json({
      access_token: 'new-mock-access-token',
      refresh_token: 'new-mock-refresh-token',
      token_type: 'bearer',
    })
  }),

  http.get(`${API_URL}/inventory`, () => {
    return HttpResponse.json(mockInventory)
  }),

  http.get(`${API_URL}/inventory/medications`, () => {
    return HttpResponse.json(mockMedications)
  }),

  http.post(`${API_URL}/inventory/medications`, async ({ request }) => {
    const body = await request.json() as { nregistro: string }
    const found = mockMedications.find((m) => m.national_code === body.nregistro)
    if (found) return HttpResponse.json(found, { status: 201 })
    const created = {
      id: `med-new-${body.nregistro}`,
      national_code: body.nregistro,
      name: `Amoxicilina 500mg`,
      barcode: null,
      laboratory: 'Lab C',
      dosage: '500 mg',
      prescription: false,
      cpresc: 'Sin Receta',
      active_ingredient_name: 'AMOXICILINA',
      presentation_name: 'comprimidos',
      lots: [],
    }
    return HttpResponse.json(created, { status: 201 })
  }),

  http.delete(`${API_URL}/inventory/medications/:id`, ({ params }) => {
    return new HttpResponse(null, { status: 204 })
  }),

  http.post(`${API_URL}/inventory/lots`, async ({ request }) => {
    const body = await request.json() as { medication_id: string; quantity: number }
    return HttpResponse.json({
      id: `lot-new-${Date.now()}`,
      medication_id: body.medication_id,
      user_id: 'u1',
      quantity: body.quantity,
      expiry_date: null,
      daily_dose: null,
      treatment_days: null,
      dose_start_date: null,
      effective_quantity: null,
      acquired_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, { status: 201 })
  }),

  http.put(`${API_URL}/inventory/lots/:id`, async ({ request, params }) => {
    const body = await request.json()
    return HttpResponse.json({
      id: params.id as string,
      medication_id: 'med-1',
      user_id: 'u1',
      quantity: (body as { quantity?: number }).quantity ?? 0,
      expiry_date: null,
      daily_dose: null,
      treatment_days: null,
      dose_start_date: null,
      effective_quantity: null,
      acquired_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
  }),

  http.delete(`${API_URL}/inventory/lots/:id`, () => {
    return new HttpResponse(null, { status: 204 })
  }),

  http.get(`${API_URL}/alerts`, () => {
    return HttpResponse.json({ expiry: [], depletion: [] })
  }),

  http.get(`${API_URL}/settings`, () => {
    return HttpResponse.json(mockSettings)
  }),

  http.put(`${API_URL}/settings/:key`, async ({ request, params }) => {
    const body = await request.json() as { value: string }
    return HttpResponse.json({ key: params.key as string, value: body.value })
  }),

  http.get(`${API_URL}/cima/search`, () => {
    return HttpResponse.json(mockCimaSearch)
  }),

  http.get(`${API_URL}/cima/barcode/:barcode`, () => {
    return HttpResponse.json(mockCimaBarcode)
  }),

  http.get(`${API_URL}/cima/:nregistro`, ({ params }) => {
    const nregistro = params.nregistro as string
    return HttpResponse.json({ ...mockCimaDetail, nregistro })
  }),
]
