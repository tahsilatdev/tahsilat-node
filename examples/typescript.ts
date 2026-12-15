import { TahsilatClient, TahsilatValidationError, type CustomerCreateParams } from 'tahsilat';

const tahsilat = new TahsilatClient(process.env.TAHSILAT_SECRET_KEY ?? '');

const params: CustomerCreateParams = {
  name: 'Ayşe',
  lastname: 'Yılmaz',
  email: 'ayse@example.com',
  phone: '5551234567',
  country: 'TR',
  metadata: { segment: 'gold' },
};

export async function createCustomer(): Promise<number | null> {
  try {
    const customer = await tahsilat.customers.create(params);

    return customer.id;
  } catch (error) {
    if (error instanceof TahsilatValidationError) {
      console.error(error.errors);

      return null;
    }

    throw error;
  }
}
