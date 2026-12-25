import { GradProgress } from '../../utils/gradProgress';
import { RequirementActions } from './Requirements';
import { FC, ReactNode } from 'react';

export interface PlannerSlots {
  /** Shown between the toolbar and the schedule. */
  aboveGrid?: ReactNode;
  /** Turns the credit total into a button. */
  onCreditsClick?: () => void;
}

export interface PlannerLayoutProps {
  progress: GradProgress;
  actions: RequirementActions;
  picker: {
    content: ReactNode;
    isOpen: boolean;
    /** Goes up each time something asks for the course list. */
    openCount: number;
    onOpen: () => void;
    onClose: () => void;
  };
  children: (slots: PlannerSlots) => ReactNode;
}

export type PlannerLayout = FC<PlannerLayoutProps>;
