import { describe, expect, it, vi } from 'vitest'
import { crearApi } from './api.js'

// Fabrica una respuesta mínima con la forma que `pedir` necesita de un fetch.
const respuesta = ({ status = 200, ok = status < 400, cuerpo = null, sinJson = false } = {}) => ({
  status, ok,
  json: sinJson ? () => Promise.reject(new Error('sin cuerpo')) : () => Promise.resolve(cuerpo),
})

describe('crearApi — el cliente HTTP entra desde afuera', () => {
  it('listar productos devuelve lo que contestó la API', async () => {
    // Arrange: el doble actúa como STUB — sólo contesta
    const fetchImpl = vi.fn().mockResolvedValue(respuesta({ cuerpo: [{ id: 1, sku: 'BEB-001' }] }))
    const api = crearApi(fetchImpl)
    // Act
    const productos = await api.productos.listar()
    // Assert
    expect(productos).toEqual([{ id: 1, sku: 'BEB-001' }])
  })

  it('listar sólo bajo stock le pide a la API la ruta con el filtro', async () => {
    // Arrange: acá el doble actúa como MOCK — el assert mira la INTERACCIÓN
    const fetchImpl = vi.fn().mockResolvedValue(respuesta({ cuerpo: [] }))
    const api = crearApi(fetchImpl)
    // Act
    await api.productos.listar(true)
    // Assert: qué URL se pidió y cuántas veces. Si alguien cambia la ruta sin querer, se pone rojo.
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(fetchImpl).toHaveBeenCalledWith('/api/productos?bajo_stock=true', expect.objectContaining({
      headers: { 'Content-Type': 'application/json' },
    }))
  })

  it('registrar un movimiento manda un POST con el cuerpo en JSON', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(respuesta({ status: 201, cuerpo: { id: 7 } }))
    const api = crearApi(fetchImpl)

    const creado = await api.movimientos.registrar({ producto_id: 1, tipo: 'SALIDA', cantidad: 10 })

    expect(creado).toEqual({ id: 7 })
    const [url, opciones] = fetchImpl.mock.calls[0]
    expect(url).toBe('/api/movimientos')
    expect(opciones.method).toBe('POST')
    expect(JSON.parse(opciones.body)).toEqual({ producto_id: 1, tipo: 'SALIDA', cantidad: 10 })
  })

  // Caso de ERROR: el mensaje que ve el usuario sale del `detail` del backend.
  it('un 400 se convierte en un Error con el motivo que mandó el backend', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(respuesta({
      status: 400, cuerpo: { detail: 'Stock insuficiente: hay 10 unidades.' },
    }))
    const api = crearApi(fetchImpl)

    await expect(api.movimientos.registrar({})).rejects.toThrow('Stock insuficiente: hay 10 unidades.')
  })

  it('un error sin cuerpo JSON se informa con el código de estado', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(respuesta({ status: 502, sinJson: true }))
    const api = crearApi(fetchImpl)

    await expect(api.categorias.listar()).rejects.toThrow('Error 502')
  })

  it('un 204 (eliminar) devuelve null sin intentar leer un cuerpo', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(respuesta({ status: 204, sinJson: true }))
    const api = crearApi(fetchImpl)

    expect(await api.categorias.eliminar(3)).toBeNull()
    expect(fetchImpl).toHaveBeenCalledWith('/api/categorias/3', expect.objectContaining({ method: 'DELETE' }))
  })

  // El CONTRATO de cada operación con la API: ruta, método y cuerpo. Vitest 2 daba
  // estas funciones por cubiertas porque la línea se DEFINÍA al crear el cliente;
  // vitest 4 mira si la función se EJECUTÓ, y ninguno de los tests de arriba las
  // llamaba. Si alguien cambia una ruta o un método sin querer, esto se pone rojo.
  it.each([
    ['crear una categoría', (api) => api.categorias.crear('Bebidas'), '/api/categorias', 'POST', { nombre: 'Bebidas' }],
    ['crear un producto', (api) => api.productos.crear({ sku: 'BEB-001', precio: 10 }), '/api/productos', 'POST', { sku: 'BEB-001', precio: 10 }],
    ['actualizar un producto', (api) => api.productos.actualizar(4, { activo: false }), '/api/productos/4', 'PATCH', { activo: false }],
    ['listar movimientos', (api) => api.movimientos.listar(), '/api/movimientos', undefined, undefined],
  ])('%s le pide a la API la ruta y el método correctos', async (_, llamar, urlEsperada, metodo, cuerpo) => {
    // Arrange: el doble actúa como MOCK — el assert mira qué se le pidió
    const fetchImpl = vi.fn().mockResolvedValue(respuesta({ cuerpo: {} }))
    const api = crearApi(fetchImpl)
    // Act
    await llamar(api)
    // Assert
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, opciones] = fetchImpl.mock.calls[0]
    expect(url).toBe(urlEsperada)
    expect(opciones.method).toBe(metodo)            // undefined = GET, el default de fetch
    expect(opciones.body === undefined ? undefined : JSON.parse(opciones.body)).toEqual(cuerpo)
  })

  it('sin un cliente propio usa el fetch del navegador', async () => {
    // Arrange: reemplazo el fetch GLOBAL, que es lo que usa la app real (`export const api`)
    const fetchGlobal = vi.fn().mockResolvedValue(respuesta({ cuerpo: [] }))
    vi.stubGlobal('fetch', fetchGlobal)
    try {
      // Act
      await crearApi().categorias.listar()
      // Assert
      expect(fetchGlobal).toHaveBeenCalledWith('/api/categorias', expect.any(Object))
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
