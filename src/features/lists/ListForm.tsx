import { useState, type FormEvent } from 'react'
import FormField from '../../components/FormField'
import InlineNotice from '../../components/InlineNotice'
import Modal from '../../components/Modal'
import type { ShoppingList, ShoppingListDraft } from '../../domain/entities/catalog'
import { ShoppingListValidationError } from '../../domain/validation/catalog'

interface ListFormProps {
  list?: ShoppingList
  onClose: () => void
  onSave: (draft: ShoppingListDraft) => Promise<void>
}

function ListForm({ list, onClose, onSave }: ListFormProps) {
  const [name, setName] = useState(list?.name ?? '')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFieldErrors({})
    setFormError('')
    try {
      setSaving(true)
      await onSave({ name })
    } catch (error) {
      if (error instanceof ShoppingListValidationError) {
        setFieldErrors(error.fieldErrors)
      } else {
        setFormError(error instanceof Error ? error.message : 'Não foi possível salvar a lista.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={list ? 'Editar lista' : 'Nova lista'}
      description="Organize uma nova compra sem alterar suas listas anteriores."
      onClose={onClose}
    >
      <form className="space-y-5" onSubmit={handleSubmit} noValidate>
        {formError && <InlineNotice kind="error">{formError}</InlineNotice>}
        <FormField label="Nome da lista" htmlFor="shopping-list-name" error={fieldErrors.name}>
          <input
            id="shopping-list-name"
            className="field-control"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            autoFocus
            placeholder="Ex.: Compra da semana"
          />
        </FormField>
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? 'Salvando...' : list ? 'Salvar alterações' : 'Criar lista'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default ListForm
