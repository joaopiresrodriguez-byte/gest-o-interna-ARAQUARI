import React, { useEffect } from 'react';

export interface FormWindowProps {
  isOpen: boolean;
  onClose: () => void;
  variant?: 'drawer' | 'modal';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  title: string;
  subtitle?: string;
  icon?: string;
  children: React.ReactNode;
  onSubmit?: (e: React.FormEvent) => void;
  submitLabel?: string;
  cancelLabel?: string;
  isSubmitting?: boolean;
  hideFooter?: boolean;
}

const SIZE_CLASSES: Record<'drawer' | 'modal', Record<NonNullable<FormWindowProps['size']>, string>> = {
  drawer: {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-2xl',
    xl: 'max-w-3xl',
  },
  modal: {
    sm: 'max-w-sm',
    md: 'max-w-lg',
    lg: 'max-w-xl',
    xl: 'max-w-2xl',
  },
};

export const FormWindow: React.FC<FormWindowProps> = ({
  isOpen,
  onClose,
  variant = 'drawer',
  size = 'md',
  title,
  subtitle,
  icon = 'add_circle',
  children,
  onSubmit,
  submitLabel = 'Salvar',
  cancelLabel = 'Cancelar',
  isSubmitting = false,
  hideFooter = false,
}) => {
  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const widthClass = SIZE_CLASSES[variant][size];

  const innerContent = (
    <>
      {/* Header Fixo */}
      <div className="shrink-0 px-6 py-4 border-b border-stone-200 bg-white flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-primary-tint text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[22px]">{icon}</span>
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-black text-stone-900 tracking-tight truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-stone-500 font-medium truncate">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => !isSubmitting && onClose()}
          disabled={isSubmitting}
          aria-label="Fechar janela"
          className="w-9 h-9 rounded-xl text-stone-400 hover:text-stone-700 hover:bg-stone-100 flex items-center justify-center transition-colors disabled:opacity-50 cursor-pointer shrink-0"
        >
          <span className="material-symbols-outlined text-[20px]">close</span>
        </button>
      </div>

      {/* Body Rolável */}
      <div className="flex-1 overflow-y-auto p-6 bg-white">
        {children}
      </div>

      {/* Footer Fixo */}
      {!hideFooter && (
        <div className="shrink-0 border-t border-stone-200 bg-stone-50 px-6 py-4 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => !isSubmitting && onClose()}
            disabled={isSubmitting}
            className="px-4 py-2.5 rounded-xl border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-5 py-2.5 rounded-xl bg-primary text-on-primary hover:brightness-110 text-xs font-black shadow-sm transition-all active:scale-[0.98] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Salvando...</span>
              </>
            ) : (
              submitLabel
            )}
          </button>
        </div>
      )}
    </>
  );

  const containerClasses =
    variant === 'drawer'
      ? `relative w-full ${widthClass} h-full bg-white shadow-2xl flex flex-col animate-in slide-in-from-right duration-200`
      : `relative w-full ${widthClass} max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-stone-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200`;

  return (
    <div
      className={`fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex ${
        variant === 'drawer' ? 'justify-end' : 'items-center justify-center p-4'
      }`}
      onClick={() => !isSubmitting && onClose()}
      role="dialog"
      aria-modal="true"
    >
      <div className={containerClasses} onClick={(e) => e.stopPropagation()}>
        {onSubmit ? (
          <form onSubmit={onSubmit} className="flex flex-col h-full min-h-0">
            {innerContent}
          </form>
        ) : (
          <div className="flex flex-col h-full min-h-0">
            {innerContent}
          </div>
        )}
      </div>
    </div>
  );
};

export default FormWindow;
