import React from 'react';
import { HelpCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useProductTour } from '@/features/onboarding/tour/useProductTour';
import type { TourId } from '@/features/onboarding/tour/tourSteps';

interface SectionTourTriggerProps {
  tourId: TourId;
  label?: string;
  className?: string;
}

/**
 * Small "?" icon shown next to a section title so users can re-open the tour
 * for the current page at any time. Matches the promise made by the welcome
 * tour ("clique no ícone de ajuda ao lado do título").
 */
export const SectionTourTrigger: React.FC<SectionTourTriggerProps> = ({
  tourId,
  label = 'Rever tutorial desta seção',
  className,
}) => {
  const { startTour } = useProductTour();
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={label}
            onClick={() => startTour(tourId)}
            // Celular: toque de 44 px; a margem negativa mantém a altura da linha do título. O ícone segue pequeno.
            className={`-my-2 h-11 w-11 shrink-0 text-muted-foreground hover:text-primary sm:my-0 sm:h-7 sm:w-7 ${className ?? ''}`}
          >
            <HelpCircle className="h-4 w-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

