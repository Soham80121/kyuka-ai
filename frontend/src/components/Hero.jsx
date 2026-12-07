import Button from "./Button";
import { useNavigate } from "react-router-dom";
function Hero() {
  const navigate = useNavigate();
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-blue-50 via-white to-indigo-100 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800 min-h-[90vh] flex items-center">

      <div className="absolute w-96 h-96 bg-blue-300 rounded-full blur-3xl opacity-20 -top-20 -left-20"></div>

      <div className="absolute w-96 h-96 bg-indigo-300 rounded-full blur-3xl opacity-20 bottom-0 right-0"></div>

      <div className="relative w-full max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-10 md:gap-14 items-center px-6 sm:px-8 pt-10 pb-14 md:py-0">

        <div className="min-w-0">

          <span className="inline-block px-4 py-2 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-medium">
            AI Powered HR Platform
          </span>

          <h1 className="mt-6 text-4xl sm:text-5xl md:text-6xl font-extrabold leading-tight text-slate-900 dark:text-white break-words">
            Smarter Employee
            <span className="text-blue-600 dark:text-blue-500"> Management</span>
          </h1>

          <p className="mt-6 text-lg text-gray-600 dark:text-darktext-muted">
            Manage employee leave requests, organize your workforce, and get instant HR policy answers using AI-powered automation.
          </p>

          <div className="mt-10 flex gap-5">
   <Button
  text="Get Started"
  onClick={() => navigate("/login")}
/>
           <button
  onClick={() =>
    document
      .getElementById("features")
      ?.scrollIntoView({
        behavior: "smooth",
      })
  }
  className="font-semibold text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition"
>
  Learn More
</button>
          </div>

        </div>

        <div className="min-w-0">

          <img
            src="https://images.unsplash.com/photo-1552664730-d307ca884978?w=900"
            alt="Hero"
            className="w-full h-auto rounded-3xl shadow-2xl md:hover:scale-105 transition duration-500"
          />

        </div>

      </div>

    </section>
  );
}

export default Hero;
