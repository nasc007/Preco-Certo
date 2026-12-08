import { useState, type FormEvent } from 'react'
import FormField from '../../components/FormField'
import InlineNotice from '../../components/InlineNotice'
import Modal from '../../components/Modal'
import type { Category, CategoryDraft } from '../../domain/entities/catalog'
import { CatalogValidationError } from '../../domain/validation/catalog'

interface CategoryFormProps {
  category?: Category
  onClose: () => void
  onSave: (draft: CategoryDraft) => Promise<void>
}

function CategoryForm({ category, onClose, onSave }: CategoryFormProps) {
  const [name, setName] = useState(category?.name ?? '')
  const [error, setError] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setFieldError('')
    try {
      setSaving(true)
      await onSave({ name })
    } catch (cause) {
      if (cause instanceof CatalogValidationError) {
        setFieldError(cause.fieldErrors.name ?? '')
      } else {
        setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a categoria.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={category ? 'Editar categoria' : 'Nova categoria'}
      description="Categorias ajudam a manter seu catálogo organizado."
      onClose={onClose}
    >
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        {error && <InlineNotice kind="error">{error}</InlineNotice>}
        <FormField label="Nome da categoria" htmlFor="category-name" error={fieldError}>
          <input
            id="category-name"
            className="field-control"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            autoFocus
            required
            placeholder="Ex.: Mercearia"
          />
        </FormField>
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? 'Salvando…' : category ? 'Salvar alterações' : 'Salvar categoria'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default CategoryForm
