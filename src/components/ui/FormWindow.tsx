import React, { useEffect, useId, useRef } from 'react';
import { Button } from './Button';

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
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';

    const focusableSelector =
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

    const focusTimer = window.setTimeout(() => {
      const container = dialogRef.current;
      if (!container) return;
      const first = container.querySelector<HTMLElement>(focusableSelector);
      first?.focus();
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(focusableSelector)
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus?.();
    };
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const widthClass = SIZE_CLASSES[variant][size];

  const innerContent = (
    <>
      {/* Header Fixo */}
      <div className="shrink-0 px-6 py-4 border-b border-slate-200 bg-white flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-primary-tint text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[22px]">{icon}</span>
          </div>
          <div className="min-w-0">
            <h2 id={titleId} className="text-base sm:text-lg font-black text-slate-900 tracking-tight truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-slate-500 font-medium truncate">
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
          className="w-11 h-11 rounded-xl text-slate-500 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors disabled:opacity-50 cursor-pointer shrink-0"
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
        <div className="shrink-0 border-t border-slate-200 bg-slate-50 px-6 py-4 flex items-center justify-end gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => !isSubmitting && onClose()}
            disabled={isSubmitting}
          >
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            loading={isSubmitting}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Salvando...' : submitLabel}
          </Button>
        </div>
      )}
    </>
  );

  const containerClasses =
    variant === 'drawer'
      ? `relative w-full ${widthClass} h-full bg-white shadow-2xl flex flex-col animate-in slide-in-from-right duration-200`
      : `relative w-full ${widthClass} max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200`;

  return (
    <div
      className={`fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex ${
        variant === 'drawer' ? 'justify-end' : 'items-center justify-center p-4'
      }`}
      onClick={() => !isSubmitting && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div ref={dialogRef} className={containerClasses} onClick={(e) => e.stopPropagation()}>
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
