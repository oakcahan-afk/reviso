import { render, screen } from '@testing-library/react';
import App from './App';

test('affiche Reviso', () => {
  render(<App />);
  expect(screen.getByText('Reviso')).toBeInTheDocument();
});
