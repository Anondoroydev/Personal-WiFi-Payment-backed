import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
  '[role="button"][tabindex]',
  '[role="link"][tabindex]',
].join(',');

function getFocusableElements() {
  const modal = document.querySelector<HTMLElement>('[aria-modal="true"]');
  const root: ParentNode = modal ?? document;
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((element) => {
    if (
      !element.isConnected ||
      element.matches(':disabled,[aria-disabled="true"],[aria-hidden="true"]') ||
      element.closest('[inert],[aria-hidden="true"]')
    ) {
      return false;
    }

    const style = window.getComputedStyle(element);
    const bounds = element.getBoundingClientRect();
    return style.display !== 'none' && style.visibility !== 'hidden' && bounds.width > 0 && bounds.height > 0;
  });
}

function focusElement(element: HTMLElement) {
  element.focus({ preventScroll: true });
  element.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
}

export function RemoteNavigation() {
  const navigate = useNavigate();
  const location = useLocation();
  const lastFocused = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const focusTimer = window.setTimeout(() => {
      const firstFocusable = getFocusableElements()[0];
      if (firstFocusable) focusElement(firstFocusable);
      document.body.classList.add('tv-remote-navigation');
    }, 100);

    return () => window.clearTimeout(focusTimer);
  }, [location.key]);

  useEffect(() => {
    const isEditable = (element: HTMLElement | null) =>
      !!element?.matches('input,textarea,[contenteditable="true"]');

    const handleFocusIn = (event: FocusEvent) => {
      if (!(event.target instanceof HTMLElement)) return;
      const modal = document.querySelector<HTMLElement>('[aria-modal="true"]');
      if (modal && !modal.contains(event.target)) {
        const firstModalControl = getFocusableElements()[0];
        if (firstModalControl) focusElement(firstModalControl);
        return;
      }
      lastFocused.current = event.target;
    };

    const handleFocusOut = () => {
      window.setTimeout(() => {
        if (document.activeElement !== document.body) return;
        const previous = lastFocused.current;
        if (previous?.isConnected && getFocusableElements().includes(previous)) {
          previous.focus({ preventScroll: true });
        } else {
          const firstFocusable = getFocusableElements()[0];
          if (firstFocusable) focusElement(firstFocusable);
        }
      }, 0);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;

      const target = event.target instanceof HTMLElement ? event.target : null;
      const isBack =
        ['Back', 'BrowserBack', 'GoBack', 'XF86Back', 'Escape', 'Return'].includes(event.key) ||
        event.keyCode === 461 ||
        event.keyCode === 10009 ||
        (event.key === 'Backspace' && !isEditable(target));

      if (isBack) {
        if (event.key === 'Backspace' && isEditable(target)) return;
        event.preventDefault();
        const historyIndex = window.history.state?.idx;
        if (typeof historyIndex === 'number' && historyIndex > 0) navigate(-1);
        else navigate('/');
        return;
      }

      if (['Select', 'Accept'].includes(event.key) || event.keyCode === 23) {
        event.preventDefault();
        target?.click();
        return;
      }

      if (['Enter', ' '].includes(event.key) && target?.matches('[role="button"][tabindex], [role="link"][tabindex]')) {
        event.preventDefault();
        target.click();
        return;
      }

      const directions: Record<string, { x: number; y: number }> = {
        ArrowUp: { x: 0, y: -1 },
        ArrowDown: { x: 0, y: 1 },
        ArrowLeft: { x: -1, y: 0 },
        ArrowRight: { x: 1, y: 0 },
      };
      const direction = directions[event.key];
      if (!direction) return;

      if (
        target?.matches('select,[role="combobox"],[role="listbox"],[role="slider"]') ||
        (isEditable(target) && (event.key === 'ArrowLeft' || event.key === 'ArrowRight'))
      ) {
        return;
      }

      const current = target?.matches(FOCUSABLE_SELECTOR)
        ? target
        : lastFocused.current?.isConnected
          ? lastFocused.current
          : null;
      const currentBounds = current?.getBoundingClientRect();
      if (!currentBounds) return;

      const centerX = currentBounds.left + currentBounds.width / 2;
      const centerY = currentBounds.top + currentBounds.height / 2;
      const candidates = getFocusableElements()
        .filter((element) => element !== current)
        .map((element) => {
          const bounds = element.getBoundingClientRect();
          const deltaX = bounds.left + bounds.width / 2 - centerX;
          const deltaY = bounds.top + bounds.height / 2 - centerY;
          const primary = deltaX * direction.x + deltaY * direction.y;
          const secondary = Math.abs(deltaX * direction.y - deltaY * direction.x);
          return { element, score: primary + secondary * 1.5, primary };
        })
        .filter((candidate) => candidate.primary > 1)
        .sort((first, second) => first.score - second.score);

      if (candidates[0]) {
        event.preventDefault();
        focusElement(candidates[0].element);
      }
    };

    window.addEventListener('focusin', handleFocusIn);
    window.addEventListener('focusout', handleFocusOut);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('focusin', handleFocusIn);
      window.removeEventListener('focusout', handleFocusOut);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [navigate]);

  return null;
}
