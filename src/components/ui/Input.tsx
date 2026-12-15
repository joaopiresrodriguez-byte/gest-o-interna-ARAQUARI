import React, { useId } from 'react';

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
    label?: string;
    error?: string;
    icon?: string;
    value: string;
    onChange: (value: string) => void;
    containerClassName?: string;
}

export const Input = React.memo<InputProps>(({
    label,
    error,
    icon,
    value,
    onChange,
    className = '',
    containerClassName = '',
    id,
    ...props
}) => {
    const generatedId = useId();
    const inputId = id || generatedId;
    const errorId = `${inputId}-error`;
    return (
        <div className={`flex flex-col gap-2 ${containerClassName}`}>
            {label && (
                <label htmlFor={inputId} className="text-xs font-black uppercase text-slate-500 ml-1 tracking-wide">
                    {label}
                </label>
            )}
            <div className="relative">
                {icon && (
                    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-[20px]">
                        {icon}
                    </span>
                )}
                <input
                    id={inputId}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    className={`w-full h-11 ${icon ? 'pl-11' : 'pl-4'} pr-4 rounded-lg border ${error ? 'border-red-500 bg-red-50/20' : 'border-slate-200 bg-white'
                        } text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-all duration-150 ${className}`}
                    {...props}
                />
            </div>
            {error && (
                <span id={errorId} role="alert" className="text-xs text-red-600 ml-1 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">error</span>
                    {error}
                </span>
            )}
        </div>
    );
});

Input.displayName = 'Input';

export interface TextAreaProps extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> {
    label?: string;
    error?: string;
    value: string;
    onChange: (value: string) => void;
    containerClassName?: string;
}

export const TextArea = React.memo<TextAreaProps>(({
    label,
    error,
    value,
    onChange,
    className = '',
    containerClassName = '',
    id,
    ...props
}) => {
    const generatedId = useId();
    const textAreaId = id || generatedId;
    const errorId = `${textAreaId}-error`;
    return (
        <div className={`flex flex-col gap-2 ${containerClassName}`}>
            {label && (
                <label htmlFor={textAreaId} className="text-xs font-black uppercase text-slate-500 ml-1">
                    {label}
                </label>
            )}
            <textarea
                id={textAreaId}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                className={`w-full p-4 rounded-lg border ${error ? 'border-red-500 bg-red-50/20' : 'border-slate-200 bg-white'
                    } text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary resize-none transition-all ${className}`}
                {...props}
            />
            {error && (
                <span id={errorId} role="alert" className="text-xs text-red-600 ml-1 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">error</span>
                    {error}
                </span>
            )}
        </div>
    );
});

TextArea.displayName = 'TextArea';
