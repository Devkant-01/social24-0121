import { useState } from 'react';
import { Routes, Route, Link } from 'react-router-dom';


export default function App() {
  const [city, setCity] = useState('');
  const [latitude, setLatitude] = useState(0);
  const [temperature, setTemperature] = useState(0);
  const getData = async () => {
    if (city == '') return;
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${city}`);
    const data = await res.json();
    const location = data.results[0].name ;
    const latitude = data.results[0].latitude ;
    const longitude = data.results[0].longitude ;
    
    const weatherResponse = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current_weather=true`);
    const weatherData = await weatherResponse.json();
    const temperature = weatherData.current_weather.temperature ;
    setTemperature(temperature);
    setLatitude(latitude);
    
  }

  return (
    <div className="h-screen flex justify-center items-center rounded-lg bg-gradient-to-r from-black via-gray-400 to-white">
        <div className="border-2 border-black rounded-md p-8 gap-2 bg-gray-200 flex flex-col w-108 bg-gradient-to-r from-gray-400 via-gray- 200 to-white">
          <p>hello</p>
          <input type="text" placeholder="enter city name" className="border-2 border-black rounded-md p-2 " onChange={(e)=>{setCity(e.target.value)}} />
          <div className="bg-black text-white rounded-md">
            <button onClick={getData} className="w-92 cursor-pointer " >click here </button>
          </div>
          <p>latitude: {latitude}</p>
          <p>temperature: {temperature}</p>
        </div>
        <Routes>
          <Route path="/" element={<App/>} ></Route><Dd>xsredxs</Dd>
        </Routes>
    </div>
  )
}