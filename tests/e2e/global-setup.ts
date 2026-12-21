import { resetFixtures } from '../db/helpers'

export default async function globalSetup() {
  await resetFixtures()
}
