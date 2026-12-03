import About from '../components/sections/About';
import Agenda from '../components/sections/Agenda';
import { Contact, Faqs } from '../components/sections/FaqContact';
import Hero from '../components/sections/Hero';
import Rooms from '../components/sections/Rooms';
import Speakers from '../components/sections/Speakers';

export default function Home() {
  return (
    <>
      <Hero />
      <About />
      <Speakers />
      <Agenda />
      <Rooms />
      <Faqs />
      <Contact />
    </>
  );
}
