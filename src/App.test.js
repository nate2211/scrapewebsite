import {render, screen, fireEvent} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import Search from './pages/Search';

test('renders the search workspace and advanced controls', () => {
  render(<MemoryRouter><Search /></MemoryRouter>);
  expect(screen.getByRole('heading', {name: /find more/i})).toBeInTheDocument();
  expect(screen.getByRole('textbox', {name: /search keywords/i})).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', {name: /advanced filters/i}));
  expect(screen.getByText('Domain')).toBeInTheDocument();
});
