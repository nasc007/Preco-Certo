import { useState, type FormEvent } from 'react'
import FormField from '../../components/FormField'
import InlineNotice from '../../components/InlineNotice'
import Modal from '../../components/Modal'
import type { Store, StoreDraft } from '../../domain/entities/catalog'
import { CatalogValidationError } from '../../domain/validation/catalog'

interface StoreFormProps {
  store?: Store
  onClose: () => void
  onSave: (draft: StoreDraft) => Promise<void>
}

function StoreForm({ store, onClose, onSave }: StoreFormProps) {
  const [name, setName] = useState(store?.name ?? '')
  const [locationLabel, setLocationLabel] = useState(store?.locationLabel ?? '')
  const [notes, setNotes] = useState(store?.notes ?? '')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFieldErrors({})
    setFormError('')
    try {
      setSaving(true)
      await onSave({ name, locationLabel, notes })
    } catch (error) {
      if (error instanceof CatalogValidationError) {
        setFieldErrors(error.fieldErrors)
      } else {
        setFormError(error instanceof Error ? error.message : 'Não foi possível salvar o supermercado.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={store ? 'Editar supermercado' : 'Novo supermercado'}
      description="Cadastre o estabelecimento para organizar seu catálogo e compras futuras."
      onClose={onClose}
    >
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        {formError && <InlineNotice kind="error">{formError}</InlineNotice>}
        <FormField label="Nome do estabelecimento" htmlFor="store-name" error={fieldErrors.name}>
          <input
            id="store-name"
            className="field-control"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            autoFocus
            required
            placeholder="Ex.: Mercado do bairro"
          />
        </FormField>
        <FormField
          label="Localização (opcional)"
          htmlFor="store-location"
          error={fieldErrors.locationLabel}
          hint="Uma referência que ajude a identificar a unidade."
        >
          <input
            id="store-location"
            className="field-control"
            value={locationLabel}
            onChange={(event) => setLocationLabel(event.target.value)}
            maxLength={100}
            placeholder="Ex.: Centro"
          />
        </FormField>
        <FormField label="Observações (opcional)" htmlFor="store-notes" error={fieldErrors.notes}>
          <textarea
            id="store-notes"
            className="field-control min-h-24 resize-y"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={500}
            placeholder="Adicione uma nota sobre este estabelecimento"
          />
        </FormField>
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? 'Salvando…' : store ? 'Salvar alterações' : 'Salvar supermercado'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default StoreForm
