import type { SessionStatus } from '@localdrop/core';
import type { TransferView } from '../lib/types';
import { CheckIcon } from './Icons';

interface StepIndicatorProps {
  status: SessionStatus;
  transfers: TransferView[];
}

export function StepIndicator({ status, transfers }: StepIndicatorProps) {
  const connected = status === 'connected';
  const hasActive = transfers.some((t) => t.status === 'active' || t.status === 'offered');
  const hasDone = transfers.some((t) => t.status === 'done');

  const currentStep = hasDone && !hasActive ? 4 : hasActive ? 3 : connected ? 2 : 1;

  const steps = [
    { id: 1, label: 'Pairing' },
    { id: 2, label: 'Connected' },
    { id: 3, label: 'Transferring' },
    { id: 4, label: 'Complete' },
  ];

  return (
    <ol className="stepper" aria-label="Transfer progress steps">
      {steps.map((step) => {
        const state =
          step.id < currentStep || (step.id === 4 && currentStep === 4)
            ? 'done'
            : step.id === currentStep
              ? 'active'
              : 'pending';
        return (
          <li key={step.id} className={`step step-${state}`}>
            <span className="step-dot" aria-hidden>
              {state === 'done' ? <CheckIcon size={13} /> : step.id}
            </span>
            <span className="step-label">{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
