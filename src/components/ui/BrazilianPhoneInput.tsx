/**
 * Componente de Input de Telefone Brasileiro
 * 
 * Focado exclusivamente em números brasileiros (+55)
 * Com validação em tempo real e feedback visual
 */

import React, { useState, useEffect, useId } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Phone, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { validateAndNormalizePhone, formatPhoneForDisplay } from '@/shared/lib/evolutionPhoneValidation';

interface BrazilianPhoneInputProps {
  /** Liga o campo a um <label htmlFor> de fora. */
  id?: string;
  value: string;
  onChange: (formatted: string, isValid: boolean, normalized: string) => void;
  placeholder?: string;
  className?: string;
  label?: string;
  error?: string;
  showValidationFeedback?: boolean;
}

/** Só o "+55" do campo vazio não conta como número. */
const temNumero = (valor: string) => valor.trim().length > 3;

function estadoDaValidacao(valor: string) {
  if (!temNumero(valor)) return null;
  const result = validateAndNormalizePhone(valor);
  if (!result.isValid) {
    return { isValid: false, message: result.error || 'Número inválido', variant: 'error' as const };
  }
  // Variante conforme correções e avisos
  const aviso = result.warning || result.corrections.map(c => c.message).join(' • ');
  return { isValid: true, message: aviso || 'Número válido', variant: aviso ? 'warning' as const : 'success' as const };
}

export const BrazilianPhoneInput: React.FC<BrazilianPhoneInputProps> = ({
  id,
  value,
  onChange,
  placeholder = 'Digite seu número',
  className,
  label,
  error: externalError,
  showValidationFeedback = true
}) => {
  const [inputValue, setInputValue] = useState(value || '+55');
  useEffect(() => {
    // Se o valor estiver vazio, sempre inicializar com +55
    setInputValue(value || '+55');
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let rawValue = e.target.value;
    
    // Garantir que sempre tenha +55 no início
    if (!rawValue.startsWith('+55')) {
      if (rawValue.startsWith('+5')) {
        rawValue = '+55';
      } else if (rawValue.startsWith('+')) {
        rawValue = '+55';
      } else if (rawValue.length === 0) {
        rawValue = '+55';
      } else {
        // Se o usuário começar a digitar sem o +55, adiciona automaticamente
        rawValue = '+55' + rawValue.replace(/^\+?55?/, '');
      }
    }
    
    setInputValue(rawValue);

    // Validar apenas se houver conteúdo suficiente (mais que apenas +55)
    const result = temNumero(rawValue) ? validateAndNormalizePhone(rawValue) : null;
    if (result?.isValid) {
      onChange(rawValue, true, result.normalized!);
    } else {
      onChange(rawValue, false, '');
    }
  };

  const formatInputMask = (val: string): string => {
    // Aplicar máscara brasileira: (XX) XXXXX-XXXX ou (XX) XXXX-XXXX
    const digits = val.replace(/\D/g, '');
    
    if (digits.length === 0) return '';
    
    // Remover +55 se houver
    const cleanDigits = digits.startsWith('55') ? digits.substring(2) : digits;
    
    if (cleanDigits.length <= 2) {
      return `(${cleanDigits}`;
    } else if (cleanDigits.length <= 7) {
      return `(${cleanDigits.slice(0, 2)}) ${cleanDigits.slice(2)}`;
    } else if (cleanDigits.length <= 11) {
      const ddd = cleanDigits.slice(0, 2);
      const firstPart = cleanDigits.slice(2, cleanDigits.length <= 10 ? 6 : 7);
      const secondPart = cleanDigits.slice(cleanDigits.length <= 10 ? 6 : 7);
      return `(${ddd}) ${firstPart}${secondPart ? `-${secondPart}` : ''}`;
    }
    
    // Limitar a 11 dígitos
    return formatInputMask(cleanDigits.slice(0, 11));
  };

  // A validação sai do texto do campo, então vale também para o número que veio pronto (rascunho salvo).
  const validationState = estadoDaValidacao(inputValue);
  const mostrarValidacao = showValidationFeedback && !!validationState;
  // Uma mensagem só: não repete o erro de fora, nem diz "Número válido" ao lado dele.
  const mostrarMensagem = mostrarValidacao
    && !(externalError && (validationState.variant === 'success' || validationState.message === externalError));
  const temDescricao = mostrarMensagem || !!externalError;
  const idGerado = useId();
  const idDaMensagem = `${id ?? idGerado}-mensagem`;

  const getValidationIcon = () => {
    if (!mostrarValidacao) return null;
    
    if (validationState.isValid) {
      return validationState.variant === 'warning' ? (
        <Info aria-hidden className="h-4 w-4 text-amber-700 dark:text-amber-400" />
      ) : (
        <CheckCircle2 aria-hidden className="h-4 w-4 text-success" />
      );
    }
    
    return <AlertCircle aria-hidden className="h-4 w-4 text-destructive" />;
  };

  const getValidationColor = () => {
    if (!mostrarValidacao) return '';
    
    if (validationState.isValid) {
      return validationState.variant === 'warning' ? 'border-warning' : 'border-success';
    }
    
    return 'border-destructive';
  };

  return (
    <div className={cn('space-y-2', className)}>
      {label && (
        <Label className="text-sm font-medium">
          {label}
        </Label>
      )}
      
      <div className="relative">
        <div className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
          <Phone className="h-4 w-4" />
        </div>
        
        <Input
          id={id}
          aria-invalid={!!externalError || (mostrarValidacao && !validationState.isValid)}
          aria-describedby={temDescricao ? idDaMensagem : undefined}
          type="tel"
          value={inputValue}
          onChange={handleChange}
          placeholder={placeholder}
          className={cn(
            'pl-10 pr-10',
            getValidationColor(),
            externalError && 'border-destructive'
          )}
          maxLength={15}
        />
        
        {mostrarValidacao && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2">
            {getValidationIcon()}
          </div>
        )}
      </div>
      
      {/* Mensagens ligadas ao campo. A região existe sempre, para o aria-live anunciar o que entrar nela. */}
      <div id={idDaMensagem} aria-live="polite" className="space-y-2 empty:!mt-0">
        {mostrarMensagem && (
          <div className={cn(
            'flex items-start gap-2 text-xs rounded-md p-2',
            validationState.variant === 'error' && 'bg-destructive/10 text-destructive',
            // --warning como texto dá ~2:1; o âmbar escuro passa 4,5 sobre o mesmo fundo (contraste.test.ts).
            validationState.variant === 'warning' && 'bg-warning/10 text-amber-800 dark:text-amber-300',
            validationState.variant === 'success' && 'bg-success/10 text-green-700 dark:text-green-400'
          )}>
            <div aria-hidden className="mt-0.5">
              {validationState.variant === 'error' && <AlertCircle className="h-3 w-3" />}
              {validationState.variant === 'warning' && <Info className="h-3 w-3" />}
              {validationState.variant === 'success' && <CheckCircle2 className="h-3 w-3" />}
            </div>
            <p className="flex-1">{validationState.message}</p>
          </div>
        )}
        
        {externalError && (
          <div className="flex items-start gap-2 text-xs text-destructive bg-destructive/10 rounded-md p-2">
            <AlertCircle aria-hidden className="h-3 w-3 mt-0.5" />
            <p className="flex-1">{externalError}</p>
          </div>
        )}
      </div>
      
      {/* Informação sobre o formato */}
      {!externalError && inputValue.length === 0 && (
        <p className="text-xs text-muted-foreground flex items-center gap-1">
          <Info className="h-3 w-3" />
          Formato: (DD) 9XXXX-XXXX
        </p>
      )}
    </div>
  );
};
