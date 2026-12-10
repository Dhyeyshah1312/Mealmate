import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/routes';
import { fakeMembership, readyHousehold, TestProviders } from '@/test/fakes';
import type { Catalogue, Category, Dish } from './catalogue';

const api = vi.hoisted(() => ({
  catalogueKeys: {
    all: (h: string) => ['catalogue', h],
    canEdit: (h: string) => ['catalogue-can-edit', h],
  },
  fetchCatalogue: vi.fn(),
  fetchCanEdit: vi.fn(),
  createDish: vi.fn(),
  updateDish: vi.fn(),
  setDishArchived: vi.fn(),
  deleteDish: vi.fn(),
  setFavourite: vi.fn(),
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
  deleteCategory: vi.fn(),
  createTag: vi.fn(),
  updateTag: vi.fn(),
  deleteTag: vi.fn(),
  reorderCategories: vi.fn(),
}));
vi.mock('./api', () => api);

const category = (id: string, name: string, role: Category['role'], sort: number): Category => ({
  id,
  name,
  slug: id,
  role,
  sort_order: sort,
  is_archived: false,
});
const dish = (id: string, category_id: string, name: string, extra: Partial<Dish> = {}): Dish => ({
  id,
  category_id,
  name,
  description: null,
  prep_notes: null,
  is_archived: false,
  tagIds: [],
  ...extra,
});

function seed(): Catalogue {
  return {
    categories: [
      category('regular-sabzi', 'Regular Sabzi', 'lunch_primary', 10),
      category('kathol', 'Kathol', 'lunch_primary', 20),
      category('fruit-sabzi', 'Fruit Sabzi', 'lunch_primary', 30),
      category('main-accompaniments', 'Main Accompaniments', 'accompaniment', 40),
      category('dal', 'Dal', 'general', 50),
      category('dinner-options', 'Dinner Options', 'dinner', 60),
    ],
    dishes: [
      dish('bhindi', 'regular-sabzi', 'Bhindi'),
      dish('chana', 'kathol', 'Chana', { prep_notes: 'Soak overnight' }),
      dish('mag', 'kathol', 'Mag'),
      dish('jamrukh', 'fruit-sabzi', 'Jamrukh Sabzi'),
      dish('roti', 'main-accompaniments', 'Roti'),
      dish('rice', 'main-accompaniments', 'Rice'),
      dish('dalfry', 'dal', 'Dal Fry'),
      dish('palak-paneer', 'dinner-options', 'Palak Paneer', { tagIds: ['paneer'] }),
      dish('pasta', 'dinner-options', 'Pasta', { is_archived: true }),
    ],
    tags: [{ id: 'paneer', name: 'Paneer', color: 'amber' }],
    favouriteIds: new Set(['mag']),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchCatalogue.mockResolvedValue(seed());
  api.fetchCanEdit.mockResolvedValue(true);
  api.setFavourite.mockResolvedValue(undefined);
  api.createDish.mockResolvedValue('new');
  api.updateDish.mockResolvedValue(undefined);
  api.setDishArchived.mockResolvedValue(undefined);
  api.deleteDish.mockResolvedValue(undefined);
  api.createCategory.mockResolvedValue(undefined);
  api.reorderCategories.mockResolvedValue(undefined);
});

function renderPage(role: 'admin' | 'member' = 'admin') {
  const router = createMemoryRouter(routes, { initialEntries: ['/inventory'] });
  render(
    <TestProviders household={readyHousehold([fakeMembership({}, role)])}>
      <RouterProvider router={router} />
    </TestProviders>,
  );
}

const section = (name: string) => screen.getByRole('region', { name });

describe('Food Inventory', () => {
  it('groups dishes by type: lunch mains, accompaniments, dinner, other', async () => {
    renderPage();
    await screen.findByText('Chana');
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['Lunch mains', 'Accompaniments', 'Dinner', 'Other dishes']);
    const lunch = section('Lunch mains');
    expect(within(lunch).getByText(/exactly one main dish/)).toBeInTheDocument();
    expect(
      within(lunch)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(['Regular Sabzi', 'Kathol', 'Fruit Sabzi']);
    expect(within(section('Accompaniments')).getByText(/Any number/)).toBeInTheDocument();
    // Chana is in Kathol; Dal is never a lunch main.
    expect(within(screen.getByTestId('category-kathol')).getByText('Chana')).toBeInTheDocument();
    expect(within(lunch).queryByText('Dal Fry')).not.toBeInTheDocument();
  });

  it('hides archived dishes until "Show archived" is on', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Chana');
    expect(screen.queryByText('Pasta')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show archived' }));
    expect(screen.getByText('Pasta')).toBeInTheDocument();
  });

  it('searches and filters by type, tag and favourites', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(await screen.findByLabelText('Search dishes'), 'cha');
    expect(screen.getByText('Chana')).toBeInTheDocument();
    expect(screen.queryByText('Bhindi')).not.toBeInTheDocument();
    expect(screen.getByText('1 dish found')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Search dishes'));

    await user.click(screen.getByRole('radio', { name: 'Accompaniments' }));
    expect(screen.getByText('Roti')).toBeInTheDocument();
    expect(screen.queryByText('Chana')).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'All' }));

    await user.click(screen.getByRole('button', { name: 'Paneer' }));
    expect(screen.getByText('Palak Paneer')).toBeInTheDocument();
    expect(screen.queryByText('Roti')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Paneer' }));

    await user.click(screen.getByRole('button', { name: 'Favourites' }));
    expect(screen.getByText('Mag')).toBeInTheDocument();
    expect(screen.queryByText('Chana')).not.toBeInTheDocument();
  });

  it('shows an empty state with a way out when nothing matches', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(await screen.findByLabelText('Search dishes'), 'zzzz');
    expect(screen.getByText('No dishes match')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('Chana')).toBeInTheDocument();
  });

  it('toggles a favourite instantly', async () => {
    const user = userEvent.setup();
    renderPage();
    const star = await screen.findByRole('button', { name: 'Add Chana to favourites' });
    expect(star).toHaveAttribute('aria-pressed', 'false');
    // The server now has it as a favourite (the page refetches after saving).
    api.fetchCatalogue.mockResolvedValue({ ...seed(), favouriteIds: new Set(['mag', 'chana']) });
    await user.click(star);
    expect(api.setFavourite).toHaveBeenCalledWith(
      fakeMembership().household.id,
      'chana',
      true,
      expect.any(String),
    );
    expect(screen.getByRole('button', { name: 'Remove Chana from favourites' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('rolls the star back and explains if saving the favourite fails', async () => {
    const user = userEvent.setup();
    api.setFavourite.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Add Chana to favourites' }));
    expect(await screen.findByText(/Can't reach the server/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Chana to favourites' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('adds a dish with tags into the chosen category', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Add dish to Kathol' }));
    const sheet = screen.getByRole('dialog', { name: 'Add dish' });
    expect(within(sheet).getByLabelText('Category')).toHaveValue('kathol');
    await user.type(within(sheet).getByLabelText('Dish name'), '  Masoor ');
    await user.click(within(sheet).getByRole('button', { name: 'Paneer' }));
    await user.click(within(sheet).getByRole('button', { name: 'Add dish' }));
    expect(api.createDish).toHaveBeenCalledWith(fakeMembership().household.id, {
      name: 'Masoor',
      categoryId: 'kathol',
      description: null,
      prepNotes: null,
      tagIds: ['paneer'],
    });
  });

  it('refuses a duplicate name in the same category before calling the server', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Add dish to Kathol' }));
    const sheet = screen.getByRole('dialog', { name: 'Add dish' });
    await user.type(within(sheet).getByLabelText('Dish name'), 'chana');
    await user.click(within(sheet).getByRole('button', { name: 'Add dish' }));
    expect(within(sheet).getByText(/already exists in this category/)).toBeInTheDocument();
    expect(api.createDish).not.toHaveBeenCalled();
  });

  it('only offers categories of the same type when editing a dish', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByText('Chana'));
    const sheet = screen.getByRole('dialog', { name: 'Edit dish' });
    const options = within(within(sheet).getByLabelText('Category'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).toEqual(['Choose a category…', 'Regular Sabzi', 'Kathol', 'Fruit Sabzi']);
  });

  it('archives, and deletes only after confirmation, explaining a blocked delete', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByText('Bhindi'));
    let sheet = screen.getByRole('dialog', { name: 'Edit dish' });
    await user.click(within(sheet).getByRole('button', { name: 'Archive' }));
    expect(api.setDishArchived).toHaveBeenCalledWith('bhindi', true);

    await user.click(await screen.findByText('Mag'));
    sheet = screen.getByRole('dialog', { name: 'Edit dish' });
    await user.click(within(sheet).getByRole('button', { name: 'Delete' }));
    expect(api.deleteDish).not.toHaveBeenCalled();
    api.deleteDish.mockRejectedValueOnce({ code: '23503', message: 'violates foreign key' });
    await user.click(within(sheet).getByRole('button', { name: 'Delete permanently' }));
    expect(api.deleteDish).toHaveBeenCalledWith('mag');
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(/Archive it instead/);
  });

  it('read-only members can view details and favourite, but not edit', async () => {
    api.fetchCanEdit.mockResolvedValue(false);
    const user = userEvent.setup();
    renderPage('member');
    await screen.findByText('Chana');
    expect(screen.getByText(/Only admins can change the catalogue/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add dish' })).not.toBeInTheDocument();
    await user.click(screen.getByText('Chana'));
    const sheet = screen.getByRole('dialog', { name: 'Chana' });
    expect(within(sheet).getByText('Soak overnight')).toBeInTheDocument();
    expect(within(sheet).queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Chana to favourites' })).toBeEnabled();
  });

  it('category manager: type is chosen at creation; categories with dishes cannot be deleted', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Categories' }));
    const sheet = screen.getByRole('dialog', { name: 'Categories' });
    expect(within(sheet).getByRole('button', { name: 'Delete Kathol' })).toBeDisabled();
    await user.type(within(sheet).getByLabelText('Name'), 'Farsan');
    await user.selectOptions(within(sheet).getByLabelText('Type'), 'general');
    await user.click(within(sheet).getByRole('button', { name: 'Add category' }));
    expect(api.createCategory).toHaveBeenCalledWith(
      fakeMembership().household.id,
      'Farsan',
      'general',
      70,
    );
  });

  it('reorders categories within a type, instantly, and saves the full order', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Categories' }));
    const sheet = screen.getByRole('dialog', { name: 'Categories' });
    // First of its type can't go up; last of its type can't go down; types never mix.
    expect(within(sheet).getByRole('button', { name: 'Move Regular Sabzi up' })).toBeDisabled();
    expect(within(sheet).getByRole('button', { name: 'Move Fruit Sabzi down' })).toBeDisabled();
    expect(
      within(sheet).getByRole('button', { name: 'Move Main Accompaniments up' }),
    ).toBeDisabled();

    // The server will return the saved order on refetch.
    const saved = seed();
    saved.categories.find((c) => c.id === 'kathol')!.sort_order = 10;
    saved.categories.find((c) => c.id === 'regular-sabzi')!.sort_order = 20;
    api.fetchCatalogue.mockResolvedValue(saved);

    await user.click(within(sheet).getByRole('button', { name: 'Move Kathol up' }));
    expect(api.reorderCategories).toHaveBeenCalledWith(fakeMembership().household.id, [
      'kathol',
      'regular-sabzi',
      'fruit-sabzi',
      'main-accompaniments',
      'dinner-options',
      'dal',
    ]);
    expect(within(sheet).getByRole('button', { name: 'Move Kathol up' })).toBeDisabled();
    await user.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(
      within(section('Lunch mains'))
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(['Kathol', 'Regular Sabzi', 'Fruit Sabzi']);
  });

  it('puts the order back and explains if saving it fails', async () => {
    const user = userEvent.setup();
    api.reorderCategories.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Categories' }));
    const sheet = screen.getByRole('dialog', { name: 'Categories' });
    await user.click(within(sheet).getByRole('button', { name: 'Move Kathol up' }));
    expect(await screen.findByText(/Can't reach the server/)).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Move Regular Sabzi up' })).toBeDisabled();
  });
});
