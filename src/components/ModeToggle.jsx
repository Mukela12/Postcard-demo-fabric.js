import { Sparkles, Wand2 } from 'lucide-react';
import './ModeToggle.css';

/**
 * Mode toggle component for switching between Simple and Advanced editor modes
 * @param {string} mode - Current editor mode ('simple' or 'advanced')
 * @param {function} onModeChange - Callback when mode changes
 */
function ModeToggle({ mode, onModeChange }) {
  return (
    <div className="mode-toggle-container">
      <div className="mode-toggle">
        <button
          className={`mode-btn ${mode === 'simple' ? 'active' : ''}`}
          onClick={() => onModeChange('simple')}
          title="Simple mode - Lock positions, edit content only"
          aria-label="Switch to Simple mode"
        >
          <Sparkles size={16} />
          <span>Simple</span>
        </button>
        <button
          className={`mode-btn ${mode === 'advanced' ? 'active' : ''}`}
          onClick={() => onModeChange('advanced')}
          title="Advanced mode - Full editing capabilities"
          aria-label="Switch to Advanced mode"
        >
          <Wand2 size={16} />
          <span>Advanced</span>
        </button>
      </div>
      <p className="mode-description">
        {mode === 'simple'
          ? 'Edit text, colors & images. Layout is locked.'
          : 'Full control - move, resize & create objects.'
        }
      </p>
    </div>
  );
}

export default ModeToggle;
